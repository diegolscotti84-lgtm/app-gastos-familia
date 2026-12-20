-- 49_cierre_mes.sql
-- Balance > "Cuentas entre vosotros": al cerrar un mes se guarda el resultado y el ajuste de cada uno.
-- El ajuste se suma (o se resta) a "Lo que transfiero" del mes siguiente. Reabrir el mes borra la fila.
-- adjustments = {"<id de la persona>": céntimos, ...}  (positivo = transfiere más; negativo = menos)
-- detail = lo que se vio al cerrar (cada gasto y el resultado), para poder consultarlo después.
-- Ejecutar en Supabase (SQL Editor) después del archivo 48. Se puede ejecutar dos veces sin problema.

create table if not exists public.month_closings (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  month         text not null check (month ~ '^\d{4}-\d{2}$'),
  adjustments   jsonb not null default '{}'::jsonb,
  detail        jsonb not null default '{}'::jsonb,
  closed_by     uuid references auth.users(id) on delete set null,
  closed_at     timestamptz not null default now(),
  unique (household_id, month)
);

alter table public.month_closings enable row level security;

drop policy if exists "month_closings_all_members" on public.month_closings;
create policy "month_closings_all_members" on public.month_closings
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.month_closings to authenticated;
revoke all on public.month_closings from anon, public;
