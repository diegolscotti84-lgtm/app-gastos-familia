-- 34_invitacion_por_enlace.sql
-- Invitar a la pareja con un enlace: Ajustes > Invitar genera un enlace para un correo concreto.
-- El enlace caduca a los 7 días, solo sirve una vez, solo para ese correo y solo para entrar en este hogar
-- (si el hogar ya tiene dos miembros, no deja entrar).
-- Ejecutar en Supabase (SQL Editor) después del archivo 33. Se puede ejecutar dos veces sin problema.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.household_invites (
  token          uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  email          text not null,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '7 days',
  used_at        timestamptz,
  used_by        uuid references auth.users(id) on delete set null
);
create index if not exists household_invites_household_idx on public.household_invites(household_id);

alter table public.household_invites enable row level security;

drop policy if exists "household_invites_members" on public.household_invites;
create policy "household_invites_members" on public.household_invites
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id() and created_by = auth.uid());

revoke all on public.household_invites from anon, public;
grant select, insert, delete on public.household_invites to authenticated;

-- Entrar al hogar con el enlace. Comprueba: sesión iniciada, que aún no seas miembro, que el enlace exista,
-- no esté usado ni caducado, que tu correo sea el de la invitación y que el hogar tenga hueco.
create or replace function public.join_with_invite(p_token uuid, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_inv public.household_invites%rowtype;
  v_count integer;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión'; end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya formas parte de un hogar';
  end if;
  select * into v_inv from public.household_invites where token = p_token for update;
  if not found then raise exception 'El enlace de invitación no es válido'; end if;
  if v_inv.used_at is not null then raise exception 'Este enlace de invitación ya se ha usado'; end if;
  if v_inv.expires_at < now() then raise exception 'Este enlace de invitación ha caducado: pide uno nuevo'; end if;
  if lower(trim(v_inv.email)) <> v_email then
    raise exception 'Este enlace es para otro correo: entra con el correo al que se envió la invitación';
  end if;
  select count(*) into v_count from public.household_members where household_id = v_inv.household_id;
  if v_count >= 2 then raise exception 'El hogar ya tiene dos miembros'; end if;

  insert into public.household_members (user_id, household_id, display_name)
  values (v_uid, v_inv.household_id, coalesce(nullif(trim(p_display_name), ''), 'Yo'));
  update public.household_invites set used_at = now(), used_by = v_uid where token = p_token;
  return v_inv.household_id;
end;
$$;

revoke all on function public.join_with_invite(uuid, text) from anon, public;
grant execute on function public.join_with_invite(uuid, text) to authenticated;
