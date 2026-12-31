-- Plan de pagos de las diferencias entre vosotros (versión 225).
-- Ejecutar en Supabase > SQL Editor después de 55_cubierto_con_aporte.sql. Es idempotente.
-- Un plan agrupa varias diferencias (debt_ledger) de la misma pareja: cuota fija al mes y aportaciones
-- que se reparten a partes iguales entre las diferencias del plan que aún deben. No cambia importes existentes.
create table if not exists public.debt_plans (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  name           text not null default 'Plan de pagos',
  debtor_id      uuid not null references auth.users(id) on delete cascade,   -- quien debe
  creditor_id    uuid not null references auth.users(id) on delete cascade,   -- a quien se le debe
  installments   smallint not null check (installments > 0),
  monthly_cents  integer not null check (monthly_cents > 0),
  start_month    text not null,                 -- 'AAAA-MM' de la primera cuota
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (debtor_id <> creditor_id)
);

create table if not exists public.debt_plan_items (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.debt_plans(id) on delete cascade,
  ledger_id      uuid not null unique references public.debt_ledger(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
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

-- Reparto de cada pago entre las diferencias del plan.
create table if not exists public.debt_plan_allocs (
  id             uuid primary key default gen_random_uuid(),
  payment_id     uuid not null references public.debt_plan_payments(id) on delete cascade,
  plan_id        uuid not null references public.debt_plans(id) on delete cascade,
  ledger_id      uuid not null references public.debt_ledger(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  amount_cents   integer not null check (amount_cents > 0)
);

create index if not exists debt_plan_items_plan_idx on public.debt_plan_items(plan_id);
create index if not exists debt_plan_payments_plan_idx on public.debt_plan_payments(plan_id);
create index if not exists debt_plan_allocs_payment_idx on public.debt_plan_allocs(payment_id);
create index if not exists debt_plan_allocs_ledger_idx on public.debt_plan_allocs(ledger_id);
create index if not exists debt_plans_household_idx on public.debt_plans(household_id);

alter table public.debt_plans enable row level security;
alter table public.debt_plan_items enable row level security;
alter table public.debt_plan_payments enable row level security;
alter table public.debt_plan_allocs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['debt_plans', 'debt_plan_items', 'debt_plan_payments', 'debt_plan_allocs'] loop
    execute format('drop policy if exists %I on public.%I', t || '_all_members', t);
    execute format('create policy %I on public.%I for all to authenticated using (household_id = public.my_household_id()) with check (household_id = public.my_household_id())', t || '_all_members', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
