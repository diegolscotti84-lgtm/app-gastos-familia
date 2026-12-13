-- 21_efectivo_cuotas_reales.sql
-- Efectivo al instante: el total es la suma de las cuotas reales (437,06 € + 6 × 25 € = 587,06 €).
-- Cuotas: dic-26 91,91 · ene-27 137,01 · feb-27 121,20 · mar-27 86,94 · abr-27 a sep-27 25,00 cada una.
-- El orden de las cuatro primeras cuotas es el de la lista de Diego; confirmar si alguna mes no coincide.
-- Ejecutar después del archivo 20.

-- 1) Total = suma de las cuotas; 10 cuotas desde diciembre de 2026 hasta septiembre de 2027.
update public.debts
set total_cents = 58706, installments = 10, start_month = '2026-12'
where total_cents = 25895;

-- 2) Importe de cada cuota (la base de datos las había repartido por igual).
update public.debt_installments i
set amount_cents = v.c
from (values (1, 9191), (2, 13701), (3, 12120), (4, 8694),
             (5, 2500), (6, 2500), (7, 2500), (8, 2500), (9, 2500), (10, 2500)) as v(n, c)
where i.number = v.n
  and i.debt_id in (select id from public.debts where total_cents = 58706);
