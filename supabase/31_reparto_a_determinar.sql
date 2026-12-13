-- 31_reparto_a_determinar.sql
-- Reparto "A determinar": para apuntar un gasto sin saber aún qué es ni cómo se reparte.
-- Mientras tanto cuenta como 50 / 50. Cuando lo averigües, edítalo y elige el reparto real.
-- La categoría "A determinar" no necesita SQL (la categoría es texto libre).
-- Ejecutar en Supabase (SQL Editor) después del archivo 30. Se puede ejecutar dos veces sin problema.

alter table public.account_movements add column if not exists split_tbd boolean not null default false;
alter table public.expenses          add column if not exists split_tbd boolean not null default false;
alter table public.house_items       add column if not exists split_tbd boolean not null default false;
