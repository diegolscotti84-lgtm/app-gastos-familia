-- 25_agenda_pendiente.sql
-- Agenda semanal: al copiar una semana a la siguiente, las casillas copiadas quedan
-- "pendientes de validar" hasta que las revisas (pending = true).
-- Ejecutar en Supabase (SQL Editor) después de los archivos 22 a 24. Se puede ejecutar dos veces sin problema.

alter table public.agenda_cells add column if not exists pending boolean not null default false;
