-- =====================================================================
-- Cambios: cuotas por línea en Deudas, cuenta común (ingresos y salidas)
-- y aportación mensual por miembro. Ejecutar en Supabase > SQL Editor.
-- Es idempotente: se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- Aportación mensual de cada miembro a la cuenta común (en céntimos)
alter table public.household_members
  add column if not exists monthly_contribution_cents integer not null default 0
  check (monthly_contribution_cents >= 0);

-- ---------------------------------------------------------------------
-- Cuotas de cada deuda (una fila por mensualidad)
-- ---------------------------------------------------------------------
create table if not exists public.debt_installments (
  id             uuid primary key default gen_random_uuid(),
  debt_id        uuid not null references public.debts(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  number         smallint not null,
  due_month      text not null check (due_month ~ '^\d{4}-\d{2}$'),
  amount_cents   integer not null check (amount_cents >= 0),
  paid_on        date,
  paid_by        uuid references auth.users(id) on delete set null,
  payment_method text,
  unique (debt_id, number)
);
create index if not exists debt_installments_debt_idx on public.debt_installments(debt_id);

-- Genera las cuotas de una deuda. Solo regenera si todavía no hay cuotas pagadas.
create or replace function public.generate_debt_installments(p_debt uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d record;
  base integer;
  i integer;
  v_month date;
begin
  select * into d from public.debts where id = p_debt;
  if d.id is null then return; end if;
  if exists (select 1 from public.debt_installments
             where debt_id = p_debt and paid_on is not null) then
    return;
  end if;
  delete from public.debt_installments where debt_id = p_debt;
  base := d.total_cents / d.installments;
  for i in 1..d.installments loop
    v_month := (to_date(d.start_month, 'YYYY-MM') + make_interval(months => i - 1))::date;
    insert into public.debt_installments (debt_id, household_id, number, due_month, amount_cents)
    values (
      p_debt, d.household_id, i, to_char(v_month, 'YYYY-MM'),
      case when i = d.installments then d.total_cents - base * (d.installments - 1) else base end
    );
  end loop;
end;
$$;

create or replace function public.debts_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.generate_debt_installments(new.id);
  return new;
end;
$$;

drop trigger if exists debts_generate_installments on public.debts;
create trigger debts_generate_installments
  after insert or update of total_cents, installments, start_month on public.debts
  for each row execute function public.debts_after_change();

-- Cuotas de las deudas que ya existían
do $$
declare r record;
begin
  for r in select id from public.debts loop
    perform public.generate_debt_installments(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Cuenta común: ingresos (cada uno deposita) y salidas (pagos del hogar)
-- ---------------------------------------------------------------------
create table if not exists public.account_movements (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  kind           text not null check (kind in ('ingreso', 'salida')),
  amount_cents   integer not null check (amount_cents > 0),
  movement_date  date not null default current_date,
  member_id      uuid references auth.users(id) on delete set null,  -- ingreso: quién ingresa; salida: quién lo pagó
  description    text not null check (length(trim(description)) > 0),
  category       text not null default 'Otros',
  split_pct      smallint not null default 50 check (split_pct in (30, 50, 70)),
  split_member   uuid references auth.users(id) on delete set null,  -- quien lleva split_pct
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists account_movements_household_idx on public.account_movements(household_id, movement_date);

create or replace function public.check_movement_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.member_id is not null and not exists (
        select 1 from public.household_members
        where user_id = new.member_id and household_id = new.household_id))
     or (new.split_member is not null and not exists (
        select 1 from public.household_members
        where user_id = new.split_member and household_id = new.household_id)) then
    raise exception 'Los miembros del movimiento deben pertenecer al hogar';
  end if;
  return new;
end;
$$;

drop trigger if exists movements_check_members on public.account_movements;
create trigger movements_check_members
  before insert or update on public.account_movements
  for each row execute function public.check_movement_members();

-- ---------------------------------------------------------------------
-- Permisos y RLS para las tablas nuevas
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.debt_installments, public.account_movements to authenticated;
revoke all on public.debt_installments, public.account_movements from anon;
revoke all on function public.generate_debt_installments(uuid) from public, anon, authenticated;

alter table public.debt_installments enable row level security;
alter table public.account_movements enable row level security;

drop policy if exists "installments_all_members" on public.debt_installments;
create policy "installments_all_members" on public.debt_installments
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "movements_all_members" on public.account_movements;
create policy "movements_all_members" on public.account_movements
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
