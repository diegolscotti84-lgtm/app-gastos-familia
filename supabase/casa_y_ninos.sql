-- =====================================================================
-- Casa y niños: gastos habituales mensuales o bimestrales con estado pagado/pendiente.
-- Ejecutar en Supabase > SQL Editor después de schema.sql y cambios_cuotas_cuenta.sql.
-- Es idempotente. Los importes del seed salen del Word del acuerdo y del Excel (luz, agua, gas).
-- =====================================================================
create table if not exists public.house_items (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  group_name     text not null check (group_name in ('casa', 'ninos')),
  amount_cents   integer not null check (amount_cents >= 0),
  split_pct      smallint not null default 50 check (split_pct in (30, 50, 70, 100)),
  split_member   uuid references auth.users(id) on delete set null,  -- quien lleva split_pct (obligatorio si es 30, 70 o 100)
  frequency      text not null default 'mensual' check (frequency in ('mensual', 'bimestral')),
  start_month    text not null check (start_month ~ '^\d{4}-\d{2}$'),
  end_month      text check (end_month is null or end_month ~ '^\d{4}-\d{2}$'),
  created_at     timestamptz not null default now()
);
create index if not exists house_items_household_idx on public.house_items(household_id);

create table if not exists public.house_payments (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid not null references public.house_items(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  due_month      text not null check (due_month ~ '^\d{4}-\d{2}$'),
  amount_cents   integer not null check (amount_cents >= 0),
  paid_on        date not null default current_date,
  paid_by        uuid references auth.users(id) on delete set null,
  payment_method text,
  created_at     timestamptz not null default now(),
  unique (item_id, due_month)
);

create or replace function public.check_house_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.split_member is not null and not exists (
        select 1 from public.household_members
        where user_id = new.split_member and household_id = new.household_id)) then
    raise exception 'El miembro del reparto debe pertenecer al hogar';
  end if;
  return new;
end;
$$;

drop trigger if exists house_items_check_members on public.house_items;
create trigger house_items_check_members
  before insert or update on public.house_items
  for each row execute function public.check_house_members();

grant select, insert, update, delete on public.house_items, public.house_payments to authenticated;
revoke all on public.house_items, public.house_payments from anon;
alter table public.house_items enable row level security;
alter table public.house_payments enable row level security;

drop policy if exists "house_items_all_members" on public.house_items;
create policy "house_items_all_members" on public.house_items
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "house_payments_all_members" on public.house_payments;
create policy "house_payments_all_members" on public.house_payments
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

-- ---------------------------------------------------------------------
-- Carga inicial (solo si no hay gastos habituales todavía)
-- Pendientes de confirmar: mes final del dentista, meses de agua y gas (bimestrales), inicio de IBI/basuras/seguro.
-- ---------------------------------------------------------------------
do $$
declare
  v_hid uuid;
  v_count integer;
  v_flor uuid;
  v_diego uuid;
begin
  select count(*) into v_count from public.households;
  if v_count <> 1 then
    raise notice 'Hay % hogares; el seed de Casa y niños se omite', v_count;
    return;
  end if;
  select id, created_by into v_hid, v_diego from public.households limit 1;
  select user_id into v_flor from public.household_members
    where household_id = v_hid and user_id <> v_diego limit 1;

  if exists (select 1 from public.house_items where household_id = v_hid) then
    return;
  end if;

  insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, split_member, frequency, start_month, end_month) values
  -- Casa (50/50)
  (v_hid, 'Hipoteca del chalet', 'casa', 116415, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'IBI (provisión)', 'casa', 1967, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Tasa de basuras (provisión)', 'casa', 2349, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Seguro del hogar (provisión)', 'casa', 2833, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Caldera Saunier Duval (provisión)', 'casa', 1425, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Comunidad de propietarios', 'casa', 5000, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Alarma Prosegur', 'casa', 4000, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Luz', 'casa', 7000, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Agua (bimestral)', 'casa', 7000, 50, null, 'bimestral', '2026-01', null),
  (v_hid, 'Gas (bimestral)', 'casa', 10000, 50, null, 'bimestral', '2026-01', null),
  (v_hid, 'Movistar', 'casa', 20490, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Google', 'casa', 1000, 50, null, 'mensual', '2026-01', null),
  (v_hid, 'Spotify (temporal)', 'casa', 2100, 50, null, 'mensual', '2026-01', null),
  -- Casa (70/30)
  (v_hid, 'Supermercado', 'casa', 75000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Coche Hyundai i30 (temporal)', 'casa', 14055, 70, v_diego, 'mensual', '2026-01', null),
  -- Niños (70/30)
  (v_hid, 'Kids & Us (inglés Nacho y Lucía)', 'ninos', 28700, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Comedor escolar', 'ninos', 10106, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Primeros del cole', 'ninos', 4837, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Extraescolares Santi', 'ninos', 4700, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Manga y Teatro Lucy', 'ninos', 3000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Jiu-Jitsu', 'ninos', 5000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Depilación Lucy', 'ninos', 5000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Polideportivo Nacho', 'ninos', 1525, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Sanitas Lu', 'ninos', 1242, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Natación Santi y Lucy', 'ninos', 1000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Líneas móviles de los hijos', 'ninos', 2000, 70, v_diego, 'mensual', '2026-01', null),
  (v_hid, 'Dentista Lu', 'ninos', 10000, 70, v_diego, 'mensual', '2026-01', null),
  -- Solo Florencia
  (v_hid, 'Gasolina Hyundai i30 (Florencia)', 'casa', 5000, 100, v_flor, 'mensual', '2026-01', null);
end $$;
