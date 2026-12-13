-- 33_gasto_para_quien.sql
-- Gastos Extra: para quién es cada gasto ("casa" y/o los ids de los hijos). Se puede elegir más de uno.
-- Ejecutar en Supabase (SQL Editor) después del archivo 32. Se puede ejecutar dos veces sin problema.

alter table public.account_movements add column if not exists for_who text[] not null default '{}';
