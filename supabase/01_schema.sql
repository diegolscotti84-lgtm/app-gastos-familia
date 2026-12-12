-- =====================================================================
-- Gastos Familia: esquema de base de datos para Supabase
-- Ejecutar completo en: Supabase > SQL Editor > New query > Run
-- Es idempotente en lo posible (se puede volver a ejecutar).
-- =====================================================================
-- Convenciones:
--  * Importes en céntimos (enteros): amount_cents, Math.round en el cliente.
--  * split_pct: porcentaje (30, 50 o 70) que lleva split_member; el otro lleva el resto.
--  * Un usuario = un miembro de un único hogar (PK en household_members.user_id).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table if not exists public.households (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Nuestra familia',
  invite_code  text not null unique
               default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.household_members (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  household_id  uuid not null references public.households(id) on delete cascade,
  display_name  text not null default 'Yo',
  joined_at     timestamptz not null default now()
);
create index if not exists household_members_household_idx on public.household_members(household_id);

create table if not exists public.children (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  position      smallint not null check (position between 1 and 3),
  name          text not null default 'Hijo',
  unique (household_id, position)
);

create table if not exists public.expenses (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  description    text not null check (length(trim(description)) > 0),
  amount_cents   integer not null check (amount_cents > 0),
  expense_date   date not null default current_date,
  paid_by        uuid not null references auth.users(id),
  split_member   uuid not null references auth.users(id),
  split_pct      smallint not null check (split_pct in (30, 50, 70)),
  child_id       uuid references public.children(id) on delete set null,  -- null = General
  category       text not null default 'Otros',
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists expenses_household_idx on public.expenses(household_id, expense_date);

create table if not exists public.settlements (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  from_member    uuid not null references auth.users(id),
  to_member      uuid not null references auth.users(id),
  amount_cents   integer not null check (amount_cents > 0),
  paid_on        date not null default current_date,
  note           text,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (from_member <> to_member)
);
create index if not exists settlements_household_idx on public.settlements(household_id);

-- ---------------------------------------------------------------------
-- Funciones auxiliares (security definer: evitan recursión en RLS)
-- ---------------------------------------------------------------------
create or replace function public.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select hm.household_id from public.household_members hm where hm.user_id = auth.uid()
$$;

-- Comprueba que pagador, miembro de reparto e hijo pertenecen al mismo hogar.
create or replace function public.check_expense_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.household_members
                 where user_id = new.paid_by and household_id = new.household_id)
     or not exists (select 1 from public.household_members
                    where user_id = new.split_member and household_id = new.household_id) then
    raise exception 'Los miembros del gasto deben pertenecer al hogar';
  end if;
  if new.child_id is not null and not exists (
       select 1 from public.children
       where id = new.child_id and household_id = new.household_id) then
    raise exception 'El hijo no pertenece al hogar';
  end if;
  return new;
end;
$$;

create or replace function public.check_settlement_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.household_members
                 where user_id = new.from_member and household_id = new.household_id)
     or not exists (select 1 from public.household_members
                    where user_id = new.to_member and household_id = new.household_id) then
    raise exception 'Las liquidaciones deben ser entre miembros del hogar';
  end if;
  return new;
end;
$$;

drop trigger if exists expenses_check_members on public.expenses;
create trigger expenses_check_members
  before insert or update on public.expenses
  for each row execute function public.check_expense_members();

drop trigger if exists settlements_check_members on public.settlements;
create trigger settlements_check_members
  before insert or update on public.settlements
  for each row execute function public.check_settlement_members();

-- ---------------------------------------------------------------------
-- Funciones de hogar: crear y unirse con código de invitación
-- ---------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hid uuid;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya formas parte de un hogar';
  end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Nuestra familia'), v_uid)
  returning id into v_hid;

  insert into public.household_members (user_id, household_id, display_name)
  values (v_uid, v_hid, coalesce(nullif(trim(p_display_name), ''), 'Yo'));

  insert into public.children (household_id, position, name)
  values (v_hid, 1, 'Nacho'), (v_hid, 2, 'Lucía'), (v_hid, 3, 'Santino');

  return v_hid;
end;
$$;

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hid uuid;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya formas parte de un hogar';
  end if;

  select h.id into v_hid from public.households h
  where h.invite_code = upper(trim(p_code));
  if v_hid is null then
    raise exception 'Código de invitación no válido';
  end if;

  select count(*) into v_count from public.household_members where household_id = v_hid;
  if v_count >= 2 then
    raise exception 'El hogar ya tiene dos miembros';
  end if;

  insert into public.household_members (user_id, household_id, display_name)
  values (v_uid, v_hid, coalesce(nullif(trim(p_display_name), ''), 'Yo'));

  return v_hid;
end;
$$;

-- Solo usuarios autenticados pueden llamar a estas funciones.
revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
revoke all on function public.my_household_id() from public, anon;
grant execute on function public.my_household_id() to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security: solo los miembros del hogar ven y editan sus datos
-- ---------------------------------------------------------------------
alter table public.households         enable row level security;
alter table public.household_members  enable row level security;
alter table public.children           enable row level security;
alter table public.expenses           enable row level security;
alter table public.settlements        enable row level security;

-- households: ver y renombrar; no se crean ni borran directamente (usar create_household)
drop policy if exists "households_select_members" on public.households;
create policy "households_select_members" on public.households
  for select to authenticated
  using (id = public.my_household_id());

drop policy if exists "households_update_members" on public.households;
create policy "households_update_members" on public.households
  for update to authenticated
  using (id = public.my_household_id())
  with check (id = public.my_household_id());

-- household_members: ver a los miembros del hogar; editar solo tu propia fila
drop policy if exists "members_select_same_household" on public.household_members;
create policy "members_select_same_household" on public.household_members
  for select to authenticated
  using (household_id = public.my_household_id());

drop policy if exists "members_update_own_row" on public.household_members;
create policy "members_update_own_row" on public.household_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and household_id = public.my_household_id());

-- children
drop policy if exists "children_all_members" on public.children;
create policy "children_all_members" on public.children
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

-- expenses
drop policy if exists "expenses_all_members" on public.expenses;
create policy "expenses_all_members" on public.expenses
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

-- settlements
drop policy if exists "settlements_all_members" on public.settlements;
create policy "settlements_all_members" on public.settlements
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

-- ---------------------------------------------------------------------
-- Storage: bucket privado 'tickets' (sin UI todavía)
-- Convención de ruta: <household_id>/<nombre-archivo>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('tickets', 'tickets', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "tickets_select_household" on storage.objects;
create policy "tickets_select_household" on storage.objects
  for select to authenticated
  using (bucket_id = 'tickets'
         and (storage.foldername(name))[1] = public.my_household_id()::text);

drop policy if exists "tickets_insert_household" on storage.objects;
create policy "tickets_insert_household" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'tickets'
              and (storage.foldername(name))[1] = public.my_household_id()::text);

drop policy if exists "tickets_update_household" on storage.objects;
create policy "tickets_update_household" on storage.objects
  for update to authenticated
  using (bucket_id = 'tickets'
         and (storage.foldername(name))[1] = public.my_household_id()::text)
  with check (bucket_id = 'tickets'
              and (storage.foldername(name))[1] = public.my_household_id()::text);

drop policy if exists "tickets_delete_household" on storage.objects;
create policy "tickets_delete_household" on storage.objects
  for delete to authenticated
  using (bucket_id = 'tickets'
         and (storage.foldername(name))[1] = public.my_household_id()::text);

-- =====================================================================
-- Deudas (Etapa 1): saldos por partida, asignables a un miembro o compartidos 50/50
-- =====================================================================
create table if not exists public.debts (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  total_cents    integer not null check (total_cents > 0),
  installments   smallint not null default 48 check (installments > 0),
  start_month    text not null check (start_month ~ '^\d{4}-\d{2}$'),  -- 'AAAA-MM'
  assigned_to    uuid references auth.users(id) on delete set null,     -- null = compartida 50/50
  paid_by        uuid references auth.users(id) on delete set null,     -- quién adelantó el dinero
  payment_method text,                                                  -- cómo se adelantó
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists debts_household_idx on public.debts(household_id);

create table if not exists public.debt_payments (
  id             uuid primary key default gen_random_uuid(),
  debt_id        uuid not null references public.debts(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  amount_cents   integer not null check (amount_cents > 0),
  paid_on        date not null default current_date,
  paid_by        uuid references auth.users(id) on delete set null,
  payment_method text,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists debt_payments_debt_idx on public.debt_payments(debt_id);

create or replace function public.check_debt_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.assigned_to is not null and not exists (
        select 1 from public.household_members
        where user_id = new.assigned_to and household_id = new.household_id))
     or (new.paid_by is not null and not exists (
        select 1 from public.household_members
        where user_id = new.paid_by and household_id = new.household_id)) then
    raise exception 'Los miembros de la deuda deben pertenecer al hogar';
  end if;
  return new;
end;
$$;

drop trigger if exists debts_check_members on public.debts;
create trigger debts_check_members
  before insert or update on public.debts
  for each row execute function public.check_debt_members();

alter table public.debts         enable row level security;
alter table public.debt_payments enable row level security;

drop policy if exists "debts_all_members" on public.debts;
create policy "debts_all_members" on public.debts
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "debt_payments_all_members" on public.debt_payments;
create policy "debt_payments_all_members" on public.debt_payments
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
-- =====================================================================
-- Arreglo de permisos: "permission denied for table household_members".
-- Da al rol "authenticated" (usuarios con sesión) acceso a las tablas de la app.
-- El acceso real sigue limitado por RLS: cada uno solo ve su hogar.
-- Es seguro ejecutarlo varias veces.
-- =====================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.households,
  public.household_members, public.children, public.expenses,
  public.settlements, public.debts, public.debt_payments to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.households, public.household_members, public.children,
  public.expenses, public.settlements, public.debts, public.debt_payments from anon;
