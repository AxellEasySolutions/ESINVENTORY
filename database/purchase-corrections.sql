-- One receipt line per transaction. Retain the original receipt and append only stock deltas.
create table inventory_access_private.purchase_corrections(
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null,
  changed_at timestamptz not null default now(), actor text not null,
  previous_row jsonb not null, corrected_row jsonb not null
);
alter table inventory_access_private.purchase_corrections enable row level security;
revoke all on inventory_access_private.purchase_corrections from public,anon,authenticated;

create function inventory_access_private.correct_purchase(p_before jsonb,p_values jsonb,p_actor text)
returns jsonb language plpgsql set search_path='' as $$
declare
 b public.compras%rowtype; c public.compras%rowtype; movement record;
 archived boolean; latest numeric; subtotal numeric; tax numeric;
begin
 select * into b from public.compras where id=(p_before->>'id')::uuid for update;
 if not found or not (to_jsonb(b) <@ p_before) then
   raise exception 'Purchase changed. Close this window and refresh before editing.';
 end if;
 c:=jsonb_populate_record(b,p_values);
 c.factura:=trim(c.factura); c.proveedor:=trim(c.proveedor);
 if coalesce(length(c.factura),0) not between 1 and 100 or coalesce(length(c.proveedor),0)=0
 or (c.proveedor<>b.proveedor and not exists(select from public.proveedores where nombre_empresa=c.proveedor))
 or c.fecha_compra is null or c.fecha_compra>current_date
 or coalesce(c.tax_ciclo,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
 or coalesce(c.estado_pago,'') not in ('Pagada','Crédito','Pendiente')
 or c.producto_id is null or c.cantidad is null or c.cantidad not between 1 and 1000000 or c.cantidad<>trunc(c.cantidad)
 or c.costo_unitario is null or c.costo_unitario not between 0 and 10000000 or c.costo_unitario<>round(c.costo_unitario,4)
 or coalesce(c.tax_tipo,'') not in ('MONTO','PORCENTAJE')
 or c.tax_porcentaje is null or c.tax_porcentaje not between 0 and 100
 or c.tax_monto is null or c.tax_monto not between 0 and 10000000000000
 then raise exception 'Check purchase fields, payment and tax.'; end if;
 archived:=exists(select from inventory_access_private.invoice_archive where 'https://drive.google.com/open?id='||drive_id=b.notas);
 if archived and (c.proveedor,c.factura,c.notas) is distinct from (b.proveedor,b.factura,b.notas)
 then raise exception 'Keep the supplier, invoice and original link of an archived receipt.'; end if;
 if not archived and (c.proveedor,c.factura) is distinct from (b.proveedor,b.factura) and exists(
   select from inventory_access_private.invoice_archive where supplier=inventory_access_private.invoice_supplier(c.proveedor) and invoice=lower(c.factura))
 then raise exception 'This invoice is already archived.'; end if;
 subtotal:=round(c.cantidad*c.costo_unitario,2);
 tax:=case when c.tax_tipo='MONTO' then round(c.tax_monto,2) else round(subtotal*c.tax_porcentaje/100,2) end;
 perform 1 from public.productos where id in (b.producto_id,c.producto_id) order by id for update;
 if not exists(select from public.productos where id=c.producto_id) then raise exception 'Product unavailable.'; end if;
 for movement in select product,sum(delta) as delta from
   (values(b.producto_id,-b.cantidad),(c.producto_id,c.cantidad)) as changes(product,delta)
   group by product having sum(delta)<>0 loop
   update public.productos set stock_actual=coalesce(stock_actual,0)+movement.delta,updated_by=p_actor,updated_at=now()
    where id=movement.product and coalesce(stock_actual,0)+movement.delta>=0;
   if not found then raise exception 'Insufficient stock to reverse this quantity. Check deliveries first.'; end if;
   insert into public.movimientos(producto_id,tipo,cantidad,concepto,updated_by)
    values(movement.product,case when movement.delta>0 then 'ENTRADA' else 'SALIDA' end,abs(movement.delta),
           'Purchase correction '||b.id||' · '||c.factura,p_actor);
 end loop;
 update public.compras set producto_id=c.producto_id,proveedor=c.proveedor,factura=c.factura,
  fecha_compra=c.fecha_compra,cantidad=c.cantidad,costo_unitario=c.costo_unitario,total=subtotal,
  estado_pago=c.estado_pago,codigo_lote=c.codigo_lote,vencimiento_producto=c.vencimiento_producto,notas=c.notas,
  tax_ciclo=c.tax_ciclo,tax_tipo=c.tax_tipo,tax_porcentaje=case when c.tax_tipo='MONTO' then 0 else c.tax_porcentaje end,
  tax_monto=tax,total_con_tax=subtotal+tax,tax_estado='PENDIENTE',tax_reportado_por=null,tax_reportado_fecha=null,
  tax_actualizado_por=p_actor,tax_actualizado_fecha=now()
 where id=b.id returning * into c;
 if (c.producto_id,c.costo_unitario) is distinct from (b.producto_id,b.costo_unitario) then
   -- Only replace a cost derived from this receipt, preserving later purchases.
   if b.producto_id<>c.producto_id and not exists(select from public.compras where producto_id=b.producto_id and (fecha,id)>(b.fecha,b.id)) then
     select costo_unitario into latest from public.compras where producto_id=b.producto_id order by fecha desc,id desc limit 1;
     if found then update public.productos set costo_unitario=latest,updated_by=p_actor,updated_at=now()
      where id=b.producto_id and costo_unitario=b.costo_unitario; end if;
   end if;
   if not exists(select from public.compras where producto_id=c.producto_id and (fecha,id)>(c.fecha,c.id)) then
     update public.productos set costo_unitario=c.costo_unitario,updated_by=p_actor,updated_at=now() where id=c.producto_id;
   end if;
 end if;
 insert into inventory_access_private.purchase_corrections(purchase_id,actor,previous_row,corrected_row)
 values(b.id,p_actor,to_jsonb(b),to_jsonb(c));
 return jsonb_build_object('id',c.id,'total',c.total_con_tax);
end $$;
revoke all on function inventory_access_private.correct_purchase(jsonb,jsonb,text) from public,anon,authenticated;

create function public.inventory_correct_purchase(p_before jsonb,p_values jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor text;
begin
 select u.nombre into actor from inventory_access_private.web_sessions s
 join public.usuarios u on u.id=s.account join inventory_access.accounting_users a on a.user_id=u.id
 where s.fingerprint=inventory_access_private.session_key() and s.expires>now() and upper(u.rol)='SUPERADMIN'
 and (inventory_access_private.profile(u.email,u.rol)->'permissions') ? 'compras';
 if actor is null then raise exception 'SuperAdmin, Purchases and Accounting access required' using errcode='42501'; end if;
 return inventory_access_private.correct_purchase(p_before,p_values,actor);
end $$;
revoke all on function public.inventory_correct_purchase(jsonb,jsonb) from public,authenticated;
grant execute on function public.inventory_correct_purchase(jsonb,jsonb) to anon;
