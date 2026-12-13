-- 24_repartos_y_meses.sql
-- 1) Repartos personalizables: households.split_options guarda los repartos que ofrece la app
--    (50 = 50/50, 70 = 70/30, 60 = 60/40, 100 = 100/0). Se cambian en Ajustes > Hogar.
--    Por eso se quitan los límites fijos (30, 50, 70) de los repartos: ahora vale cualquier % de 0 a 100.
-- 2) Inicio de cada mes de nómina movible: budget_cycles guarda el día en que empieza un mes concreto
--    (p. ej. diciembre empieza el 26/11 y enero el 24/12). El mes termina el día antes de que empiece el siguiente.
-- Ejecutar en Supabase (SQL Editor) después de los archivos 22 y 23. Se puede ejecutar dos veces sin problema.

alter table public.households add column if not exists split_options smallint[] not null default '{50,70,100}';
-- El 23 solo deja cambiar algunas columnas del hogar: se añade esta.
grant update (split_options) on public.households to authenticated;

alter table public.expenses drop constraint if exists expenses_split_pct_check;
alter table public.expenses add constraint expenses_split_pct_check check (split_pct between 0 and 100);

alter table public.account_movements drop constraint if exists account_movements_split_pct_check;
alter table public.account_movements add constraint account_movements_split_pct_check check (split_pct between 0 and 100);

alter table public.house_items drop constraint if exists house_items_split_pct_check;
alter table public.house_items add constraint house_items_split_pct_check check (split_pct between 0 and 100);

alter table public.transfer_picks drop constraint if exists transfer_picks_pct_check;
alter table public.transfer_picks add constraint transfer_picks_pct_check check (pct between 0 and 100);

create table if not exists public.budget_cycles (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  month          text not null check (month ~ '^\d{4}-\d{2}$'),   -- mes de nómina, p. ej. 2027-01
  start_date     date not null,                                  -- día en que empieza ese mes
  created_at     timestamptz not null default now(),
  unique (household_id, month)
);

alter table public.budget_cycles enable row level security;

drop policy if exists "budget_cycles_all_members" on public.budget_cycles;
create policy "budget_cycles_all_members" on public.budget_cycles
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.budget_cycles to authenticated;
revoke all on public.budget_cycles from anon, public;
