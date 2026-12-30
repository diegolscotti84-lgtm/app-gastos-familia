-- Gastos fijos: meses sueltos en los que el gasto no se hace, "No aplica este mes" (versión 223).
-- Ejecutar en Supabase > SQL Editor después de 53_mes_del_pago.sql. Es idempotente.
-- skip_months = {"2027-01","2027-04"}. null o vacío = aplica siempre que le toque, como hasta ahora.
alter table public.house_items add column if not exists skip_months text[];
notify pgrst, 'reload schema';
