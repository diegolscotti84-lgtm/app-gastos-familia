-- 32_saldo_inicial.sql
-- Balance: saldo con el que empieza cada mes la cuenta común (se ajusta al final de la pestaña Balance).
-- households.opening_balances = {"2026-12": 125000, ...} en céntimos, un valor por mes.
-- Ejecutar en Supabase (SQL Editor) después del archivo 31. Se puede ejecutar dos veces sin problema.

alter table public.households add column if not exists opening_balances jsonb not null default '{}'::jsonb;

-- Tras el SQL 23 solo se pueden cambiar columnas concretas de households: se permite también esta.
grant update (opening_balances) on public.households to authenticated;
