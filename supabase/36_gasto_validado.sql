-- 36_gasto_validado.sql
-- Gastos Extra: casilla "validado" en cada gasto extra, para marcar los que ya se han revisado y están bien.
-- Ejecutar en Supabase (SQL Editor) después del archivo 35. Se puede ejecutar dos veces sin problema.

alter table public.account_movements add column if not exists validated boolean not null default false;
