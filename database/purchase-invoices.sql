-- Requires inventory-web-sessions.sql. No image or OCR payload is stored here.
create table inventory_access_private.invoice_archive (
  supplier text not null, invoice text not null, digest text not null unique,
  drive_id text not null unique, posted_at timestamptz not null default now(),
  primary key(supplier,invoice)
);
alter table inventory_access_private.invoice_archive enable row level security;
revoke all on inventory_access_private.invoice_archive from public,anon,authenticated;
create function public.inventory_invoice(p_doc jsonb, p_check boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor text; vendor text:=trim(p_doc->>'vendor'); ref text:=trim(p_doc->>'number');
  key1 text:=lower(vendor); key2 text:=lower(ref); fingerprint text:=p_doc->>'digest';
  file_id text:=p_doc->>'file'; purchase_date date:=(p_doc->>'date')::date;
  payment text:=p_doc->>'payment'; tax bigint:=(p_doc->>'tax')::bigint;
  due bigint:=(p_doc->>'total')::bigint; subtotal bigint:=0; running bigint:=0;
  distributed bigint:=0; portion bigint; item record; lines jsonb:=p_doc->'items';
begin
 select u.nombre into actor from inventory_access_private.web_sessions s
 join public.usuarios u on u.id=s.account join inventory_access.accounting_users a on a.user_id=u.id
 where s.fingerprint=inventory_access_private.session_key() and s.expires>now()
 and upper(u.rol) in ('ADMIN','SUPERADMIN') and (inventory_access_private.profile(u.email,u.rol)->'permissions') ? 'compras';
 if actor is null then raise exception 'Purchases and Accounting access required' using errcode='42501'; end if;
 if coalesce(length(ref),0) not between 1 and 100 or coalesce(fingerprint,'') !~ '^[0-9a-f]{64}$'
 or not exists(select from public.proveedores where nombre_empresa=vendor)
 or purchase_date is null or purchase_date>current_date or payment is null or payment not in ('Pagada','Pendiente','Crédito')
 or tax is null or tax<0 or due is null or due<=tax or coalesce(jsonb_array_length(lines),0) not between 1 and 200
 then raise exception 'Check invoice details'; end if;
 if exists(select from inventory_access_private.invoice_archive where (supplier,invoice)=(key1,key2) or digest=fingerprint)
 or exists(select from public.compras where lower(trim(proveedor))=key1 and lower(trim(factura))=key2)
 then raise exception 'Already recorded. Check purchase history.'; end if;
 for item in select * from jsonb_to_recordset(lines) x(id uuid,qty numeric,unit numeric) loop
   if item.qty is null or item.qty<>trunc(item.qty) or item.qty not between 1 and 1000000 or item.unit is null
   or item.unit not between 0 and 10000000 or item.unit<>round(item.unit,4)
   or not exists(select from public.productos where id=item.id) then raise exception 'Check product, price and quantity'; end if;
   subtotal:=subtotal+round(item.qty*item.unit*100)::bigint;
 end loop;
 if subtotal+tax<>due then raise exception 'Items plus tax must equal invoice total'; end if;
 if p_check is not false then return jsonb_build_object('valid',true); end if;
 if coalesce(file_id,'') !~ '^[A-Za-z0-9_-]{10,180}$' then raise exception 'Drive upload required'; end if;
 insert into inventory_access_private.invoice_archive(supplier,invoice,digest,drive_id) values(key1,key2,fingerprint,file_id);
 perform 1 from public.productos where id in (select (v->>'id')::uuid from jsonb_array_elements(lines) v) order by id for update;
 for item in select *,round(qty*unit*100)::bigint amount from jsonb_to_recordset(lines) x(id uuid,qty numeric,unit numeric) loop
   running:=running+item.amount;
   portion:=round(tax::numeric*running/subtotal)::bigint-distributed;
   distributed:=distributed+portion;
   insert into public.compras(producto_id,proveedor,factura,cantidad,costo_unitario,total,estado_pago,notas,fecha_compra,tax_tipo,
      tax_porcentaje,tax_monto,total_con_tax,tax_ciclo,tax_estado,updated_by)
   values(item.id,vendor,ref,item.qty,item.unit,item.amount/100.0,payment,'https://drive.google.com/open?id='||file_id,
      purchase_date,'MONTO',0,portion/100.0,(item.amount+portion)/100.0,to_char(purchase_date,'YYYY-MM'),'PENDIENTE',actor);
   insert into public.movimientos(producto_id,tipo,cantidad,concepto,updated_by)
     values(item.id,'ENTRADA',item.qty,'Purchase Invoice: '||ref||' ('||vendor||')',actor);
   update public.productos set stock_actual=coalesce(stock_actual,0)+item.qty,costo_unitario=item.unit,updated_by=actor,updated_at=now() where id=item.id;
 end loop;
 return jsonb_build_object('recorded',jsonb_array_length(lines));
end $$;
revoke execute on function public.inventory_invoice(jsonb,boolean) from public,authenticated;
grant execute on function public.inventory_invoice(jsonb,boolean) to anon;
