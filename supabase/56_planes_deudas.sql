-- Planes de pago de las diferencias entre vosotros (versión 225).
-- Ejecutar en Supabase > SQL Editor después de 55_cubierto_con_aporte.sql. Es idempotente.
-- Una diferencia (debt_ledger) puede tener un plan: cuota fija al mes y aportaciones extra.
-- No cambia importes existentes.
create table if not exists public.debt_plans (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  ledger_id      uuid not null unique references public.debt_ledger(id) on delete cascade,
  installments   smallint not null check (installments > 0),
  monthly_cents  integer not null check (monthly_cents > 0),
  start_month    text not null,                 -- 'AAAA-MM' de la primera cuota
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create table if not exists public.debt_plan_payments (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.debt_plans(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  amount_cents   integer not null check (amount_cents > 0),
  paid_on        date not null default current_date,
  kind           text not null default 'extra' check (kind in ('cuota', 'extra')),
  due_month      text,                          -- mes de la cuota (solo kind = 'cuota')
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists debt_plan_payments_plan_idx on public.debt_plan_payments(plan_id);
create index if not exists debt_plans_household_idx on public.debt_plans(household_id);

alter table public.debt_plans enable row level security;
alter table public.debt_plan_payments enable row level security;

drop policy if exists "debt_plans_all_members" on public.debt_plans;
create policy "debt_plans_all_members" on public.debt_plans
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "debt_plan_payments_all_members" on public.debt_plan_payments;
create policy "debt_plan_payments_all_members" on public.debt_plan_payments
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.debt_plans, public.debt_plan_payments to authenticated;
revoke all on public.debt_plans, public.debt_plan_payments from anon;

notify pgrst, 'reload schema';
