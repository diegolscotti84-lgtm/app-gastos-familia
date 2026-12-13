-- 27_agenda_semanas_validadas.sql
-- Agenda semanal: desde la semana actual en adelante, los horarios salen "sin confirmar"
-- (en amarillo) hasta que pulsas "Validar toda la semana". Aquí se guardan las semanas validadas.
-- Ejecutar en Supabase (SQL Editor) después del archivo 25. Se puede ejecutar dos veces sin problema.

create table if not exists public.agenda_weeks (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  week_start     date not null,                                   -- lunes de la semana validada
  validated_by   uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (household_id, week_start)
);

alter table public.agenda_weeks enable row level security;

drop policy if exists "agenda_weeks_all_members" on public.agenda_weeks;
create policy "agenda_weeks_all_members" on public.agenda_weeks
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.agenda_weeks to authenticated;
revoke all on public.agenda_weeks from anon, public;
