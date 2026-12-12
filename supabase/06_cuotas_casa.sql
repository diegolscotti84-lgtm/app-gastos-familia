-- =====================================================================
-- Casa: gastos fraccionados con calendario de pagos, y gastos sin fecha todavía.
-- Ejecutar en Supabase > SQL Editor DESPUÉS de 05_casa_y_ninos.sql. Es idempotente.
-- =====================================================================
alter table public.house_items drop constraint if exists house_items_frequency_check;
alter table public.house_items add constraint house_items_frequency_check
  check (frequency in ('mensual', 'bimestral', 'fraccionado'));
alter table public.house_items alter column start_month drop not null;

create table if not exists public.house_schedule (
  id            uuid primary key default gen_random_uuid(),
  item_id       uuid not null references public.house_items(id) on delete cascade,
  household_id  uuid not null references public.households(id) on delete cascade,
  due_month     text not null check (due_month ~ '^\d{4}-\d{2}$'),
  amount_cents  integer not null check (amount_cents >= 0),
  unique (item_id, due_month)
);
grant select, insert, update, delete on public.house_schedule to authenticated;
revoke all on public.house_schedule from anon;
alter table public.house_schedule enable row level security;
drop policy if exists "house_schedule_all_members" on public.house_schedule;
create policy "house_schedule_all_members" on public.house_schedule
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

do $$
declare
  v_hid uuid;
  v_id uuid;
begin
  if (select count(*) from public.households) <> 1 then
    raise notice 'Hay varios hogares; este script se omite';
    return;
  end if;
  select id into v_hid from public.households limit 1;

  -- Agua y gas: sin mes fijado; los configuras en la app.
  update public.house_items set start_month = null
    where household_id = v_hid and name in ('Agua (bimestral)', 'Gas (bimestral)');
  -- Dentista: hasta febrero de 2027 incluido.
  update public.house_items set end_month = '2027-02'
    where household_id = v_hid and name = 'Dentista Lu';

  -- Sustituye las provisiones mensuales por los pagos reales fraccionados.
  delete from public.house_items
    where household_id = v_hid and name in ('IBI (provisión)', 'Tasa de basuras (provisión)',
      'Seguro del hogar (provisión)', 'Caldera Saunier Duval (provisión)')
      and not exists (select 1 from public.house_payments p where p.item_id = house_items.id);

  if not exists (select 1 from public.house_items where household_id = v_hid and name = 'IBI') then
    insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, frequency)
    values (v_hid, 'IBI', 'casa', 23598, 50, 'fraccionado') returning id into v_id;
    insert into public.house_schedule (item_id, household_id, due_month, amount_cents) values
      (v_id, v_hid, '2026-12', 8000), (v_id, v_hid, '2027-01', 8000), (v_id, v_hid, '2027-02', 7598);
  end if;

  if not exists (select 1 from public.house_items where household_id = v_hid and name = 'Tasa de basuras') then
    insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, frequency)
    values (v_hid, 'Tasa de basuras', 'casa', 28189, 50, 'fraccionado') returning id into v_id;
    insert into public.house_schedule (item_id, household_id, due_month, amount_cents) values
      (v_id, v_hid, '2027-01', 9400), (v_id, v_hid, '2027-02', 9400), (v_id, v_hid, '2027-03', 9389);
  end if;

  if not exists (select 1 from public.house_items where household_id = v_hid and name = 'Caldera Saunier Duval') then
    insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, frequency)
    values (v_hid, 'Caldera Saunier Duval', 'casa', 17100, 50, 'fraccionado') returning id into v_id;
    insert into public.house_schedule (item_id, household_id, due_month, amount_cents) values
      (v_id, v_hid, '2027-02', 5700), (v_id, v_hid, '2027-03', 5700), (v_id, v_hid, '2027-04', 5700);
  end if;

  -- Seguro del hogar (340 €, pago único): sin mes todavía.
  if not exists (select 1 from public.house_items where household_id = v_hid and name = 'Seguro del hogar') then
    insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, frequency)
    values (v_hid, 'Seguro del hogar', 'casa', 34000, 50, 'fraccionado');
  end if;
end $$;

-- Spotify no es temporal: solo se llama Spotify.
update public.house_items set name = 'Spotify'
  where name in ('Spotify (temporal)', 'Spotify (plan familiar compartido — temporal Etapa 1)');
