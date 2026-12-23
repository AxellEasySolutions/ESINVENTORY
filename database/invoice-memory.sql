-- Apply after purchase-invoices.sql. No files, OCR text or prices in the dictionary.
create table inventory_access_private.invoice_matches (
 supplier text not null, sku text not null, title text not null, product uuid not null references public.productos(id) on delete cascade,
 catalog text not null, changed_at timestamptz not null default now(),
 primary key(supplier,sku,title)
);
alter table inventory_access_private.invoice_matches enable row level security;
revoke all on inventory_access_private.invoice_matches from public,anon,authenticated;

create function inventory_access_private.invoice_supplier(v text) returns text
language sql immutable set search_path='' as $$
 select case when regexp_replace(upper(v),'[^A-Z0-9]','','g') ~ '^MC{1,2}OYS(BUILDINGSUPPLY)?$'
 then 'mccoys' else lower(trim(v)) end
$$;
revoke all on function inventory_access_private.invoice_supplier(text) from public,anon,authenticated;

create function public.inventory_invoice_memory(p_vendor text,p_rows jsonb default '[]',p_number text default '',p_order text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 k text:=inventory_access_private.invoice_supplier(p_vendor);
 line record; matched text; duplicate boolean;
begin
 if not exists(select from inventory_access_private.web_sessions s join public.usuarios u on u.id=s.account
 join inventory_access.accounting_users a on a.user_id=u.id
 where s.fingerprint=inventory_access_private.session_key() and s.expires>now()
 and upper(u.rol) in ('ADMIN','SUPERADMIN') and (inventory_access_private.profile(u.email,u.rol)->'permissions') ? 'compras')
 then raise exception 'Purchases and Accounting access required' using errcode='42501'; end if;
 if not exists(select from public.proveedores where nombre_empresa=p_vendor)
 or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>200 then raise exception 'Invalid supplier or list'; end if;
 for line in select * from jsonb_to_recordset(p_rows) x(sku text,title text,product uuid) loop
   select nombre into matched from public.productos where id=line.product;
   if matched is null or coalesce(length(trim(line.title)),0) not between 2 and 180 or coalesce(line.sku,'!') !~ '^[A-Z0-9]{0,32}$'
   then raise exception 'Invalid mapping'; end if;
   insert into inventory_access_private.invoice_matches(supplier,sku,title,product,catalog)
   values(k,line.sku,upper(trim(line.title)),line.product,matched)
   on conflict(supplier,sku,title) do update set product=excluded.product,catalog=excluded.catalog,changed_at=now();
 end loop;
 select exists(select from public.compras where inventory_access_private.invoice_supplier(proveedor)=k
 and lower(trim(factura)) in (nullif(lower(trim(p_number)),''),nullif(lower(trim(p_order)),''),nullif(lower(trim(p_order)),'')||'-00'))
 into duplicate;
 return jsonb_build_object('duplicate',duplicate,'matches',coalesce((select jsonb_agg(to_jsonb(m)) from
 (select sku,title,product,catalog from inventory_access_private.invoice_matches where supplier=k order by changed_at desc limit 4000)m),'[]'),
 'prices',coalesce((select jsonb_object_agg(h.producto_id,h.costo_unitario) from
 (select distinct on (producto_id) producto_id,costo_unitario from public.compras
 where inventory_access_private.invoice_supplier(proveedor)=k and producto_id is not null and costo_unitario>0
 order by producto_id,fecha_compra desc nulls last,fecha desc nulls last)h),'{}'));
end $$;
revoke all on function public.inventory_invoice_memory(text,jsonb,text,text) from public,authenticated;
grant execute on function public.inventory_invoice_memory(text,jsonb,text,text) to anon;

create or replace function public.inventory_invoice(p_doc jsonb, p_check boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor text; vendor text:=trim(p_doc->>'vendor'); ref text:=trim(p_doc->>'number');
  key1 text:=inventory_access_private.invoice_supplier(vendor); key2 text:=lower(ref); fingerprint text:=p_doc->>'digest';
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
 if exists(select from inventory_access_private.invoice_archive where (inventory_access_private.invoice_supplier(supplier),invoice)=(key1,key2) or digest=fingerprint)
 or exists(select from public.compras where inventory_access_private.invoice_supplier(proveedor)=key1
 and lower(trim(factura)) in (key2,nullif(lower(p_doc->>'order'),''),nullif(lower(p_doc->>'order'),'')||'-00'))
 then raise exception 'Already recorded. Check purchase history.'; end if;
 for item in select * from jsonb_to_recordset(lines) x(id uuid,qty numeric,unit numeric) loop
   if item.qty is null or item.qty<>trunc(item.qty) or item.qty not between 1 and 1000000 or item.unit is null
   or item.unit not between 0 and 10000000 or item.unit<>round(item.unit,4)
   or not exists(select from public.productos where id=item.id) then raise exception 'Check product, price and quantity'; end if;
   subtotal:=subtotal+round(item.qty*item.unit*100)::bigint;
 end loop;
 if subtotal<=0 or subtotal+tax<>due then raise exception 'Items plus tax must equal invoice total'; end if;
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
 if jsonb_array_length(coalesce(p_doc->'matches','[]'))>0 then
   perform public.inventory_invoice_memory(vendor,p_doc->'matches');
 end if;
 return jsonb_build_object('recorded',jsonb_array_length(lines));
end $$;
revoke execute on function public.inventory_invoice(jsonb,boolean) from public,authenticated;
grant execute on function public.inventory_invoice(jsonb,boolean) to anon;
