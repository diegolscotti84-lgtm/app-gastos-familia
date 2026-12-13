-- 18_ajuste_excel_financiacion.sql
-- Ajuste con el Excel "Pagos Aplazados": Financiación cuotas (Pasaje Argentina), 858,96 €,
-- 8 cuotas de 107,37 € desde octubre de 2026. Solo cambia si todavía no hay cuotas pagadas (lo regenera la base de datos).
-- Ejecutar después del archivo 17.

update public.debts
set installments = 8, start_month = '2026-10'
where total_cents = 85896;
