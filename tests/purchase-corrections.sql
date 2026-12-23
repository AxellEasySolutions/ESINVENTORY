-- Run only inside a rollback transaction.
begin;
do $$
declare
 p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); r uuid:=gen_random_uuid();
 original jsonb; current_row jsonb; result jsonb;
begin
 begin
  perform public.inventory_correct_purchase('{}','{}');
  raise exception 'Unauthenticated call was allowed';
 exception when insufficient_privilege then null; end;
 insert into public.productos(id,sku,nombre,categoria,stock_actual,costo_unitario)
 values(p,p::text,'Correction test','Test',35,1),(q,q::text,'Correction test','Test',0,0);
 insert into public.compras(id,producto_id,proveedor,factura,fecha_compra,cantidad,costo_unitario,total,estado_pago,tax_tipo,tax_ciclo,tax_porcentaje,tax_monto,tax_estado)
 values(r,p,'Fixture','T001',current_date,35,1,35,'Pagada','PORCENTAJE','2026-12',0,0,'REPORTADO');
 select to_jsonb(x) into original from public.compras x where id=r;
 result:=inventory_access_private.correct_purchase(original,'{"cantidad":30,"costo_unitario":1.334,"tax_porcentaje":8.25}','Test');
 if result->>'total' is null or (result->>'total')::numeric<>43.32 or (select stock_actual from productos where id=p)<>30
 or not exists(select from movimientos where producto_id=p and tipo='SALIDA' and cantidad=5)
 or not exists(select from compras where id=r and tax_estado='PENDIENTE') then raise exception 'Calculation failed'; end if;
 begin
  perform inventory_access_private.correct_purchase(original,'{"cantidad":50}','Test');
  raise exception 'Stale change accepted';
 exception when others then if sqlerrm not like 'Purchase changed%' then raise;end if;end;
 select to_jsonb(x) into current_row from public.compras x where id=r;
 update productos set stock_actual=2 where id=p;
 begin
  perform inventory_access_private.correct_purchase(current_row,jsonb_build_object('producto_id',q),'Test');
  raise exception 'Negative stock allowed';
 exception when others then if sqlerrm not like 'Insufficient stock%' then raise;end if;end;
 update productos set stock_actual=30 where id=p;
 perform inventory_access_private.correct_purchase(current_row,jsonb_build_object('producto_id',q,'cantidad',4),'Test');
 if (select stock_actual from productos where id=p)<>0 or (select stock_actual from productos where id=q)<>4
 or (select count(*) from inventory_access_private.purchase_corrections where purchase_id=r)<>2 then raise exception 'Transfer failed'; end if;
end $$;
rollback;
