-- 30_lineas_agenda.sql
-- Agenda semanal: número de líneas por hijo y de los padres (Extras), configurable en Ajustes > Agenda.
-- households.agenda_lines = {"<id del hijo>": 4, "extras": 3}. Si falta alguno, se usan 3 por hijo y 2 de Extras.
-- Ejecutar en Supabase (SQL Editor) después del archivo 29. Se puede ejecutar dos veces sin problema.

alter table public.households add column if not exists agenda_lines jsonb not null default '{}'::jsonb;

-- Antes solo se permitían 3 líneas por bloque; ahora hasta 8.
alter table public.agenda_rows drop constraint if exists agenda_rows_line_check;
alter table public.agenda_rows add constraint agenda_rows_line_check check (line between 1 and 8);

-- Tras el SQL 23 solo se pueden cambiar columnas concretas de households: se permite también esta.
grant update (agenda_lines) on public.households to authenticated;
