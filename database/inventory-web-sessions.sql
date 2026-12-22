set local lock_timeout='3s';
create table inventory_access_private.web_sessions(
 fingerprint bytea primary key, account uuid not null references public.usuarios(id) on delete cascade,
 expires timestamptz not null default now()+interval '8 hours');
revoke all on inventory_access_private.web_sessions from public,anon,authenticated;
alter table inventory_access_private.web_sessions enable row level security;
create function inventory_access_private.session_key() returns bytea language sql stable set search_path='' as $$
 select sha256(convert_to(nullif(current_setting('request.headers',true),'')::jsonb->>'x-inventory-session','UTF8'))
$$;
create function inventory_access_private.access_now() returns jsonb language sql stable security definer set search_path='' as $$
 select inventory_access_private.profile(u.email,u.rol) || jsonb_build_object('name',u.nombre)
 from inventory_access_private.web_sessions s join public.usuarios u on u.id=s.account
 where fingerprint=inventory_access_private.session_key() and expires>now()
$$;
create function inventory_access_private.invalidate_web() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from inventory_access_private.web_sessions where account=old.id; return new; end $$;
create trigger invalidate_inventory_sessions after update of password,email on public.usuarios for each row execute function inventory_access_private.invalidate_web();
create function public.inventory_open_web(p_email text,p_password text) returns text language plpgsql security definer set search_path='' as $$
declare a jsonb; t text;
begin
 a:=public.inventory_login(p_email,p_password);
 if a->>'id' is null then raise exception 'Invalid account' using errcode='42501'; end if;
 t:=gen_random_uuid()::text||gen_random_uuid()::text;
 delete from inventory_access_private.web_sessions where expires<=now();
 insert into inventory_access_private.web_sessions(fingerprint,account) values(sha256(convert_to(t,'UTF8')),(a->>'id')::uuid);
 return t;
end $$;
create function public.inventory_close_web() returns void language sql security definer set search_path='' as $$
 delete from inventory_access_private.web_sessions where fingerprint=inventory_access_private.session_key()
$$;
create function public.inventory_directory_names(p_kind text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p jsonb:=inventory_access_private.access_now()->'permissions';
begin
 if p_kind='proveedores' and p ? 'compras' then
 return coalesce((select jsonb_agg(jsonb_build_object('nombre_empresa',nombre_empresa)) from public.proveedores),'[]');
 elsif p_kind='contratistas' and p ?| array['salidas','movil','etiquetas'] then
 return coalesce((select jsonb_agg(jsonb_build_object('first_name',first_name,'middle_name',middle_name,'last_name',last_name,'phone',phone)) from public.contratistas),'[]');
 end if;
 return '[]';
end $$;
revoke execute on function inventory_access_private.session_key(),inventory_access_private.access_now(),inventory_access_private.invalidate_web() from public,anon,authenticated;
grant execute on function inventory_access_private.access_now() to anon;
revoke execute on function public.inventory_open_web(text,text),public.inventory_close_web(),public.inventory_directory_names(text) from public,authenticated;
grant execute on function public.inventory_open_web(text,text),public.inventory_close_web(),public.inventory_directory_names(text) to anon;

create function public.inventory_submit_request(p_order jsonb, p_lines jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare rid uuid;
begin
 if coalesce(jsonb_array_length(p_lines),0)=0 or exists(select 1 from jsonb_array_elements(p_lines) x where coalesce((x->>'cantidad')::int,0)<=0) then raise exception 'Invalid request lines'; end if;
 insert into public.requests(numero_orden,obra_destino,solicitante,notas,entrega_programada,estado,estado_seguimiento,created_by)
 values(p_order->>'numero_orden',p_order->>'obra_destino',p_order->>'solicitante',p_order->>'notas',(p_order->>'entrega_programada')::timestamp,'Pendiente','Aprobado / Listo en Bodega',p_order->>'created_by') returning id into rid;
 insert into public.request_items(request_id,producto_id,external_name,external_sku,cantidad)
 select rid,producto_id,external_name,external_sku,cantidad from jsonb_to_recordset(p_lines) as lines(producto_id uuid,external_name text,external_sku text,cantidad integer);
 return rid;
end $$;
revoke execute on function public.inventory_submit_request(jsonb,jsonb) from public,authenticated;
grant execute on function public.inventory_submit_request(jsonb,jsonb) to anon;
