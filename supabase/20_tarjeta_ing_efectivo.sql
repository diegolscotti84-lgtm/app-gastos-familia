-- 20_tarjeta_ing_efectivo.sql
-- Tarjeta ING (gastos de Florencia con su tarjeta, "varios"): 2.303,13 € compartidos y 600 € de Florencia,
-- hasta noviembre de 2027. Se toma diciembre de 2026 a noviembre de 2027 (12 cuotas): revisar el mes de inicio.
-- Ejecutar después del archivo 19.

update public.debts set installments = 12, start_month = '2026-12' where total_cents = 230313;
update public.debts set installments = 12, start_month = '2026-12' where total_cents = 60000;
