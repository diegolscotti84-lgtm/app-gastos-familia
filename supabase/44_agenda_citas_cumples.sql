-- 44. Agenda: nuevos tipos de evento "cita" y "cumple" (cumpleaños, se repiten cada año).
-- Ejecutar una vez en Supabase, SQL Editor. No borra datos y se puede ejecutar dos veces.
alter table public.agenda_events drop constraint if exists agenda_events_kind_check;
alter table public.agenda_events add constraint agenda_events_kind_check
  check (kind in ('festivo', 'viaje', 'salida', 'otro', 'cita', 'cumple'));
