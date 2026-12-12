-- 15_deudas_historial.sql
-- Historial de diferencias entre deudas: cuando uno paga al 100 % una cuota que
-- correspondía a otro reparto, se guarda cuánto debe el otro miembro y hasta cuándo queda pendiente.
-- Ejecutar en Supabase (SQL Editor) después de los archivos 01 a 14.

create table if not exists public.debt_ledger (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  debt_id        uuid references public.debts(id) on delete set null,
  debtor_id      uuid not null references auth.users(id) on delete cascade,   -- quien debe
  creditor_id    uuid not null references auth.users(id) on delete cascade,   -- a quien se le debe
  amount_cents   integer not null check (amount_cents > 0),
  origin         text not null,                                              -- p. ej. "Préstamo Santander · cuota 3"
  origin_date    date not null default current_date,
  settled_on     date,                                                       -- null = pendiente
  settled_by     uuid references auth.users(id) on delete set null,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (debtor_id <> creditor_id)
);
create index if not exists debt_ledger_household_idx on public.debt_ledger(household_id);

alter table public.debt_ledger enable row level security;

drop policy if exists "debt_ledger_all_members" on public.debt_ledger;
create policy "debt_ledger_all_members" on public.debt_ledger
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update on public.debt_ledger to authenticated;
revoke all on public.debt_ledger from anon;
