-- 26_mas_hijos.sql
-- Ajustes > Hijos: se pueden añadir y quitar hijos (antes eran 3 fijos).
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema.

alter table public.children drop constraint if exists children_position_check;
alter table public.children add constraint children_position_check check (position between 1 and 20);
