-- 16_perdon_deudas.sql
-- Perdón de deuda: cada miembro pulsa "Perdonar" y elige quién asume la deuda al 100 %.
-- Solo cuando los dos han pulsado y coinciden en quién asume, la deuda queda perdonada.
-- Ejecutar después del archivo 15.

alter table public.debts add column if not exists forgiven_on date;

create table if not exists public.debt_forgiveness (
  debt_id        uuid not null references public.debts(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  member_id      uuid not null references auth.users(id) on delete cascade,   -- quien pulsa
  assumer_id     uuid not null references auth.users(id) on delete cascade,   -- quien asume el 100 %
  requested_on   timestamptz not null default now(),
  primary key (debt_id, member_id)
);

alter table public.debt_forgiveness enable row level security;

drop policy if exists "debt_forgiveness_select" on public.debt_forgiveness;
create policy "debt_forgiveness_select" on public.debt_forgiveness
  for select to authenticated using (household_id = public.my_household_id());

drop policy if exists "debt_forgiveness_insert_own" on public.debt_forgiveness;
create policy "debt_forgiveness_insert_own" on public.debt_forgiveness
  for insert to authenticated
  with check (household_id = public.my_household_id() and member_id = auth.uid());

drop policy if exists "debt_forgiveness_update_own" on public.debt_forgiveness;
create policy "debt_forgiveness_update_own" on public.debt_forgiveness
  for update to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());

drop policy if exists "debt_forgiveness_delete_own" on public.debt_forgiveness;
create policy "debt_forgiveness_delete_own" on public.debt_forgiveness
  for delete to authenticated using (member_id = auth.uid());

grant select, insert, update, delete on public.debt_forgiveness to authenticated;
revoke all on public.debt_forgiveness from anon;
