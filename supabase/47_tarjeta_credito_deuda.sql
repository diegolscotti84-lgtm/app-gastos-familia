-- 47_tarjeta_credito_deuda.sql
-- Tarjetas de crédito que suman a una deuda: una forma de pago (Ajustes > Formas de pago) puede llevar
-- una deuda asociada. Los gastos fijos y extra pagados con ella no restan del balance de la cuenta común:
-- cada uno se añade como un "cargo" (una cuota más) en esa deuda.
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema; no borra datos.

alter table public.payment_methods
  add column if not exists debt_id uuid references public.debts(id) on delete set null;
-- Solo cuentan los gastos desde esta fecha (para no sumar gastos antiguos que ya estaban en la deuda).
alter table public.payment_methods
  add column if not exists debt_since date;

-- Cargo enlazado a su gasto: si se borra o se corrige el gasto, el cargo se borra con él.
alter table public.debt_installments
  add column if not exists house_payment_id uuid references public.house_payments(id) on delete cascade;
alter table public.debt_installments
  add column if not exists movement_id uuid references public.account_movements(id) on delete cascade;
alter table public.debt_installments
  add column if not exists origin text;

create unique index if not exists debt_installments_house_payment_uq
  on public.debt_installments(house_payment_id) where house_payment_id is not null;
create unique index if not exists debt_installments_movement_uq
  on public.debt_installments(movement_id) where movement_id is not null;

-- Al cambiar el número de cuotas se regeneran solo las cuotas normales; los cargos de tarjeta se conservan
-- y se numeran detrás.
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
             where debt_id = p_debt and paid_on is not null
               and house_payment_id is null and movement_id is null) then
    return;
  end if;
  delete from public.debt_installments
    where debt_id = p_debt and house_payment_id is null and movement_id is null;
  update public.debt_installments set number = number + 10000 where debt_id = p_debt;
  base := d.total_cents / d.installments;
  for i in 1..d.installments loop
    v_month := (to_date(d.start_month, 'YYYY-MM') + make_interval(months => i - 1))::date;
    insert into public.debt_installments (debt_id, household_id, number, due_month, amount_cents)
    values (
      p_debt, d.household_id, i, to_char(v_month, 'YYYY-MM'),
      case when i = d.installments then d.total_cents - base * (d.installments - 1) else base end
    );
  end loop;
  update public.debt_installments x set number = d.installments + s.rn
    from (select id, row_number() over (order by due_month, number) as rn
            from public.debt_installments where debt_id = p_debt and number > 10000) s
   where x.id = s.id;
end;
$$;
revoke all on function public.generate_debt_installments(uuid) from public, anon, authenticated;
