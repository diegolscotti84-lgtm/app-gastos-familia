-- =====================================================================
-- Coche Hyundai i30 ya no es temporal. Selección de transferencias a la cuenta común por gasto y mes.
-- Ejecutar en Supabase > SQL Editor después de 11_listas_habituales.sql. Es idempotente.
-- =====================================================================
update public.house_items set name = 'Coche Hyundai i30'
  where name in ('Coche Hyundai i30 (temporal)');

create table if not exists public.transfer_picks (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  member_id     uuid not null references auth.users(id) on delete cascade,
  item_id       uuid not null references public.house_items(id) on delete cascade,
  due_month     text not null check (due_month ~ '^\d{4}-\d{2}$'),
  pct           smallint not null check (pct in (0, 30, 50, 70, 100)),
  unique (member_id, item_id, due_month)
);

grant select, insert, update, delete on public.transfer_picks to authenticated;
revoke all on public.transfer_picks from anon;
alter table public.transfer_picks enable row level security;

drop policy if exists "transfer_picks_all_members" on public.transfer_picks;
create policy "transfer_picks_all_members" on public.transfer_picks
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
