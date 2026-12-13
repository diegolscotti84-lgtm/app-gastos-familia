-- 23_seguridad_rls.sql
-- Seguridad: cierra la base de datos para que solo los miembros autenticados del hogar
-- vean y cambien datos. Nadie sin sesión (rol "anon", el de la clave pública) puede leer
-- ni escribir ninguna tabla ni llamar a ninguna función.
-- Ejecutar en Supabase > SQL Editor después del archivo 22 (fecha de pago y agenda). Es idempotente: no borra datos.
-- Al final muestra una tabla de "problemas": si sale vacía, todo está bien.

-- Requiere el archivo 22 (la app ya usa households.cycle_day y las tablas de agenda).
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'households' and column_name = 'cycle_day') then
    raise exception 'Ejecuta antes supabase/22_fecha_pago_y_agenda_semanal.sql (falta households.cycle_day)';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1) Todas las tablas de public con RLS activo y sin ningún permiso para anon.
--    Incluye cualquier tabla creada a mano desde el panel, no solo las de estos SQL.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('alter table public.%I enable row level security', r.relname);
    execute format('revoke all on public.%I from anon, public', r.relname);
  end loop;

  -- Vistas y vistas materializadas: tampoco para anon (las vistas se saltan el RLS).
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    execute format('revoke all on public.%I from anon, public', r.relname);
  end loop;
end $$;

revoke all on all sequences in schema public from anon, public;

-- ---------------------------------------------------------------------
-- 2) Funciones: anon no puede ejecutar ninguna. La app (con sesión) solo usa estas tres.
--    Las funciones de los triggers siguen funcionando: el permiso solo se comprueba al
--    crear el trigger, no cada vez que salta. Se excluyen las funciones de extensiones.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and not exists (select 1 from pg_depend d
                      where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from anon, public', r.sig);
  end loop;
end $$;

grant execute on function public.my_household_id() to authenticated;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
-- Solo la usan los triggers: nadie la llama directamente.
revoke all on function public.generate_debt_installments(uuid) from authenticated;

-- ---------------------------------------------------------------------
-- 3) Lo que se cree en el futuro en public tampoco será accesible para anon.
--    (Supabase da permisos a anon por defecto en cada tabla nueva.)
-- ---------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, public;
alter default privileges in schema public revoke all on sequences from anon, public;
alter default privileges in schema public revoke all on functions from anon, public;

-- ---------------------------------------------------------------------
-- 4) Ajustes finos de permisos para los usuarios con sesión
-- ---------------------------------------------------------------------
-- households: la app solo cambia el nombre y el día de inicio del mes (cycle_day). No se puede tocar el código de invitación
-- ni el creador, ni crear o borrar hogares directamente (se crea con create_household).
revoke insert, update, delete on public.households from authenticated;
grant select on public.households to authenticated;
grant update (name) on public.households to authenticated;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'households' and column_name = 'cycle_day') then
    grant update (cycle_day) on public.households to authenticated;
  end if;
end $$;

-- household_members: solo se entra con create_household / join_household y nadie se
-- puede borrar ni cambiar de hogar. Cada uno edita su nombre y su aportación.
revoke insert, update, delete on public.household_members from authenticated;
grant select on public.household_members to authenticated;
grant update (display_name, monthly_contribution_cents) on public.household_members to authenticated;

-- debt_forgiveness: al editar tu petición de perdón, no puedes moverla a otro hogar.
drop policy if exists "debt_forgiveness_update_own" on public.debt_forgiveness;
create policy "debt_forgiveness_update_own" on public.debt_forgiveness
  for update to authenticated
  using (member_id = auth.uid() and household_id = public.my_household_id())
  with check (member_id = auth.uid() and household_id = public.my_household_id());

drop policy if exists "debt_forgiveness_delete_own" on public.debt_forgiveness;
create policy "debt_forgiveness_delete_own" on public.debt_forgiveness
  for delete to authenticated
  using (member_id = auth.uid() and household_id = public.my_household_id());

-- ---------------------------------------------------------------------
-- 5) Solo hay una familia: si alguien desconocido crea una cuenta, no puede crear
--    otro hogar. Unirse ya está limitado a dos miembros (join_household).
-- ---------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hid uuid;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya formas parte de un hogar';
  end if;
  if exists (select 1 from public.households) then
    raise exception 'Ya existe el hogar de la familia: únete con el código de invitación';
  end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Nuestra familia'), v_uid)
  returning id into v_hid;

  insert into public.household_members (user_id, household_id, display_name)
  values (v_uid, v_hid, coalesce(nullif(trim(p_display_name), ''), 'Yo'));

  insert into public.children (household_id, position, name)
  values (v_hid, 1, 'Nacho'), (v_hid, 2, 'Lucía'), (v_hid, 3, 'Santino');

  return v_hid;
end;
$$;
revoke all on function public.create_household(text, text) from anon, public;
grant execute on function public.create_household(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6) Fotos de tickets: el bucket sigue privado (solo con enlace firmado y sesión).
-- ---------------------------------------------------------------------
update storage.buckets set public = false where id = 'tickets';

-- ---------------------------------------------------------------------
-- 7) Comprobación final. Si no sale ninguna fila, la base de datos está cerrada.
-- ---------------------------------------------------------------------
select 'Tabla sin RLS' as problema, c.relname::text as objeto
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
union all
select 'anon tiene permiso en tabla', table_name::text || ' (' || privilege_type || ')'
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
union all
select 'anon puede ejecutar función', p.oid::regprocedure::text
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and has_function_privilege('anon', p.oid, 'execute')
  and not exists (select 1 from pg_depend d
                  where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
union all
select 'Política abierta a todos', tablename::text || ' · ' || policyname
from pg_policies
where schemaname in ('public', 'storage')
  and ('anon' = any(roles) or 'public' = any(roles)
       or qual = 'true' or with_check = 'true')
union all
select 'Bucket público', id::text
from storage.buckets where public;
