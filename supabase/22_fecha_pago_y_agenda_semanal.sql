-- 22_fecha_pago_y_agenda_semanal.sql
-- 1) Fecha aproximada de pago en cada gasto de casa y niños (para "Lo que transfiero este mes").
--    Valores: 'inicio', 'mitad', 'final' o un día del mes del 1 al 31. Vacío = sin fecha.
-- 2) Agenda semanal (como el calendario de la nevera):
--    agenda_rows   = cada línea de la tabla (3 por hijo y 2 de Extras), con su nombre y su horario habitual por día.
--    agenda_cells  = cambios de un día concreto (p. ej. ese jueves sale a las 16 en vez de a las 17).
--    agenda_events = festivos, viajes y salidas por rango de días, sin horas.
-- 3) Meses de nómina a nómina: households.cycle_day = día desde el que ya cuenta el mes siguiente
--    (la nómina entra entre el 25 y el 30 del mes anterior). Se cambia en Ajustes > Hogar.
--    account_movements.budget_month = mes al que cuenta un ingreso cuando no es el calculado
--    (p. ej. la nómina de diciembre que entra antes por la paga de Navidad).
-- Ejecutar en Supabase (SQL Editor) después de los archivos 01 a 21. Se puede ejecutar dos veces sin problema.

alter table public.house_items add column if not exists pay_when text;
alter table public.house_items drop constraint if exists house_items_pay_when_check;
alter table public.house_items add constraint house_items_pay_when_check
  check (pay_when is null or pay_when ~ '^(inicio|mitad|final|[1-9]|[12][0-9]|3[01])$');

alter table public.households add column if not exists cycle_day smallint not null default 25;
alter table public.households drop constraint if exists households_cycle_day_check;
alter table public.households add constraint households_cycle_day_check check (cycle_day between 1 and 31);

alter table public.account_movements add column if not exists budget_month text;
alter table public.account_movements drop constraint if exists account_movements_budget_month_check;
alter table public.account_movements add constraint account_movements_budget_month_check
  check (budget_month is null or budget_month ~ '^\d{4}-\d{2}$');

create table if not exists public.agenda_rows (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  child_id       uuid references public.children(id) on delete cascade,   -- null = Extras (Diego, Florencia)
  line           smallint not null check (line between 1 and 3),
  label          text not null default '',                                -- p. ej. "Insti", "Jiu Jitsu"
  schedule       jsonb not null default '{}'::jsonb,                      -- {"1": "8:20 a 14:20", ..., "7": ""} (1 = lunes)
  created_at     timestamptz not null default now()
);
create index if not exists agenda_rows_household_idx on public.agenda_rows(household_id);

create table if not exists public.agenda_cells (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  row_id         uuid not null references public.agenda_rows(id) on delete cascade,
  cell_date      date not null,
  text           text not null default '',                                -- vacío = ese día no hay nada
  created_at     timestamptz not null default now(),
  unique (row_id, cell_date)
);
create index if not exists agenda_cells_household_idx on public.agenda_cells(household_id);

create table if not exists public.agenda_events (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  kind           text not null check (kind in ('festivo', 'viaje', 'salida', 'otro')),
  who            text not null default 'Todos',                           -- Todos, Diego, Florencia o el nombre de un hijo
  title          text not null default '',
  start_date     date not null,
  end_date       date not null,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists agenda_events_household_idx on public.agenda_events(household_id);

alter table public.agenda_rows   enable row level security;
alter table public.agenda_cells  enable row level security;
alter table public.agenda_events enable row level security;

drop policy if exists "agenda_rows_all_members" on public.agenda_rows;
create policy "agenda_rows_all_members" on public.agenda_rows
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "agenda_cells_all_members" on public.agenda_cells;
create policy "agenda_cells_all_members" on public.agenda_cells
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

drop policy if exists "agenda_events_all_members" on public.agenda_events;
create policy "agenda_events_all_members" on public.agenda_events
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.agenda_rows, public.agenda_cells, public.agenda_events to authenticated;
revoke all on public.agenda_rows, public.agenda_cells, public.agenda_events from anon;
