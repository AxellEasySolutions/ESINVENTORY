create schema if not exists material_private;
revoke all on schema material_private from public,anon,authenticated;
create table material_private.decisions(
 item uuid primary key, request_id uuid not null, label text not null,
 outcome text not null, product uuid, sku text, reviewer text, recorded timestamptz default clock_timestamp()
);
alter table material_private.decisions enable row level security;
revoke all on material_private.decisions from public,anon,authenticated;
create index material_label_idx on material_private.decisions(label,recorded desc);
alter table public.request_items add column external_sku text;

create function material_private.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare k text:=lower(btrim(new.external_name)); p public.productos; d material_private.decisions;
begin
 if new.producto_id is not null or nullif(k,'') is null then new.external_sku:=null; return new; end if;
 -- Only accept a supplied SKU when its catalog name agrees.
 select * into p from public.productos where sku=new.external_sku and lower(btrim(nombre))=k;
 if p.id is null then
   select * into d from material_private.decisions where label=k and
    (outcome in ('create','link') or (request_id=new.request_id and outcome in ('known','reject')))
    order by (request_id=new.request_id) desc,recorded desc limit 1;
   select * into p from public.productos where id=d.product;
 end if;
 if p.id is null and (select count(*) from public.productos where lower(btrim(nombre))=k)=1 then
   select * into p from public.productos where lower(btrim(nombre))=k;
 end if;
 new.external_sku:=p.sku;
 insert into material_private.decisions(item,request_id,label,outcome,product,sku)
 values(new.id,new.request_id,k,case when p.id is not null then 'known' when d.outcome='reject' then 'reject' else 'pending' end,p.id,p.sku);
 return new;
end $$;
create trigger capture_external_material before insert on public.request_items for each row execute function material_private.capture();

create function public.material_review(p_email text,p_password text,p_action text default 'list',p_item uuid default null,p_input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor jsonb; d material_private.decisions; p public.productos; title text:=btrim(p_input->>'name'); cat text:=btrim(p_input->>'category'); unit text:=btrim(p_input->>'unit');
begin
 actor:=public.inventory_login(p_email,p_password);
 if upper(coalesce(actor->>'rol',''))<>'SUPERADMIN' then raise exception 'SuperAdmin access required.' using errcode='42501'; end if;
 if p_action='list' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.external_name,'qty',i.cantidad,'order',r.numero_orden,'site',r.obra_destino,'by',r.created_by) order by d1.recorded)
 from material_private.decisions d1 join public.request_items i on i.id=d1.item join public.requests r on r.id=i.request_id
 where d1.outcome='pending' and r.estado<>'Cancelado' and i.producto_id is null and lower(btrim(i.external_name))=d1.label),'[]'::jsonb);
 end if;
 if p_action is null or p_action not in ('create','link','reject') then raise exception 'Invalid decision.'; end if;
 select a.* into d from material_private.decisions a join public.request_items i on a.item=i.id join public.requests r on r.id=i.request_id
 where a.item=p_item and a.outcome='pending' and r.estado<>'Cancelado' and i.producto_id is null and lower(btrim(i.external_name))=a.label for update of r,i,a;
 if not found then raise exception 'This request changed. Refresh the review list.'; end if;
 if p_action='create' then
 if coalesce(length(title),0) not between 1 and 160 or coalesce(length(cat),0) not between 1 and 60 or coalesce(length(unit),0) not between 1 and 20 or (title||cat||unit) ~ '[<>]' then raise exception 'Check product name, category and unit.'; end if;
 lock table public.productos in share row exclusive mode;
 if exists(select from public.productos where lower(btrim(nombre)) in (lower(title),d.label)) or exists(select from material_private.decisions a join public.productos b on a.product=b.id where a.label=d.label and a.outcome in ('create','link')) then raise exception 'Already in catalog. Link the existing SKU.'; end if;
 insert into public.productos(sku,nombre,categoria,unidad_medida,stock_actual,stock_minimo,costo_unitario,updated_by)
 values('MR-'||upper(left(replace(gen_random_uuid()::text,'-',''),10)),title,cat,unit,0,0,0,actor->>'nombre') returning * into p;
 elsif p_action='link' then
 select * into strict p from public.productos where id=(p_input->>'product')::uuid for key share;
 end if;
 update material_private.decisions set product=p.id,sku=p.sku,outcome=p_action,reviewer=actor->>'email',recorded=clock_timestamp() where item=p_item;
 if p.id is not null then update public.request_items set external_sku=p.sku where id=p_item; end if;
 return jsonb_build_object('sku',p.sku);
end $$;
revoke all on function public.material_review(text,text,text,uuid,jsonb) from public;
grant execute on function public.material_review(text,text,text,uuid,jsonb) to anon,authenticated;
notify pgrst,'reload schema';