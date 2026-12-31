-- Aportaciones puntuales a una diferencia entre vosotros, sin plan (versión 228).
-- Ejecutar en Supabase > SQL Editor después de 56_planes_deudas.sql. Es idempotente.
-- Solo informativo: no cuenta en el Balance ni en las transferencias.
create table if not exists public.debt_ledger_payments (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  ledger_id      uuid not null references public.debt_ledger(id) on delete cascade,
  amount_cents   integer not null check (amount_cents > 0),
  paid_on        date not null default current_date,
  paid_by        uuid references auth.users(id) on delete set null,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists debt_ledger_payments_ledger_idx on public.debt_ledger_payments(ledger_id);
alter table public.debt_ledger_payments enable row level security;
drop policy if exists "debt_ledger_payments_all_members" on public.debt_ledger_payments;
create policy "debt_ledger_payments_all_members" on public.debt_ledger_payments
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
grant select, insert, update, delete on public.debt_ledger_payments to authenticated;
revoke all on public.debt_ledger_payments from anon;
notify pgrst, 'reload schema';
