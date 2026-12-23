create or replace function public.inventory_correct_purchase(p_before jsonb,p_values jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor text;
begin
 select u.nombre into actor from inventory_access_private.web_sessions s
 join public.usuarios u on u.id=s.account join inventory_access.accounting_users a on a.user_id=u.id
 where s.fingerprint=inventory_access_private.session_key() and s.expires>now() and upper(u.rol) in ('ADMIN','SUPERADMIN')
 and (inventory_access_private.profile(u.email,u.rol)->'permissions') ? 'compras';
 if actor is null then raise exception 'Admin or SuperAdmin with Purchases and Accounting access required' using errcode='42501'; end if;
 return inventory_access_private.correct_purchase(p_before,p_values,actor);
end $$;
revoke all on function public.inventory_correct_purchase(jsonb,jsonb) from public,authenticated;
grant execute on function public.inventory_correct_purchase(jsonb,jsonb) to anon;
