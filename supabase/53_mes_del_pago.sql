-- Gastos fijos: mes del Balance en el que cuenta un pago, si no es el de su fecha (versión 192).
-- Ejecutar en Supabase > SQL Editor después de 52_importes_por_mes_y_anual.sql. Es idempotente.
-- null = el mes que toca por la fecha de pago, como hasta ahora.
alter table public.house_payments add column if not exists budget_month text;
alter table public.house_payments drop constraint if exists house_payments_budget_month_check;
alter table public.house_payments add constraint house_payments_budget_month_check
  check (budget_month is null or budget_month ~ '^\d{4}-\d{2}$');
notify pgrst, 'reload schema';
