-- 35_nombre_pareja.sql
-- Ajustes > Familia: poder cambiar también el nombre que se muestra de la pareja.
-- Solo cambia el nombre (display_name) del otro miembro de TU hogar; nada más (ni correo, ni aportación, ni hogar).
-- Ejecutar en Supabase (SQL Editor) después del archivo 34. Se puede ejecutar dos veces sin problema.

create or replace function public.set_partner_name(p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hid uuid := public.my_household_id();
begin
  if v_uid is null or v_hid is null then raise exception 'Debes iniciar sesión'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Escribe el nombre de tu pareja'; end if;
  update public.household_members
     set display_name = left(trim(p_name), 40)
   where household_id = v_hid and user_id <> v_uid;
end;
$$;

revoke all on function public.set_partner_name(text) from anon, public;
grant execute on function public.set_partner_name(text) to authenticated;
