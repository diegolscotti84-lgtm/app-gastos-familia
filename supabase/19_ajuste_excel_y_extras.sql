-- 19_ajuste_excel_y_extras.sql
-- Ajuste con el Excel "Pagos Aplazados" y extras de diciembre (Excel "Extras").
-- Ejecutar después del archivo 18. Las cuotas se regeneran solas si todavía no hay cuotas pagadas.

-- 1) Préstamo Regalos Santander: 31 cuotas desde enero de 2026 (la última puede ser más pequeña).
update public.debts set installments = 31, start_month = '2026-01' where total_cents = 234760;

-- 2) Efectivo al instante Santander: 10 cuotas de diciembre de 2026 a septiembre de 2027.
update public.debts set installments = 10, start_month = '2026-12' where total_cents = 25895;

-- 3) Pasaje de Florencia (gastos varios de la familia): 4 cuotas de junio a septiembre de 2027, 50/50.
update public.debts set installments = 4, start_month = '2027-06', assigned_to = null where total_cents = 49648;

-- 4) Extras de diciembre: como salidas de la cuenta común, 50/50 (se pueden cambiar luego en la app).
insert into public.account_movements
  (household_id, kind, amount_cents, movement_date, member_id, description, category, split_pct, split_member, created_by)
select h.id, 'salida', v.cents, date '2026-12-01', null, v.descr, v.cat, 50, h.created_by, h.created_by
from public.households h
cross join (values
  (1997,  'Extra: amazon', 'Otros'),
  (12700, 'Extra: campamentos (seña campamento navidad Santi + pijamada)', 'Ocio'),
  (1125,  'Extra: cine (entradas Doomsday)', 'Ocio'),
  (1500,  'Extra: comidas', 'Alimentación'),
  (6735,  'Extra: farmacia', 'Salud'),
  (11896, 'Extra: halloween / navidad (árbol)', 'Hogar'),
  (2219,  'Extra: parking', 'Transporte'),
  (2626,  'Extra: pollos', 'Alimentación'),
  (2000,  'Extra: regalos (amigo de Nacho)', 'Otros'),
  (29075, 'Extra: restaurantes (seña cena fin de año)', 'Ocio'),
  (9715,  'Extra: ropa (Lefties, vestido, cárdigan de Lucía)', 'Ropa')
) as v(cents, descr, cat)
where not exists (
  select 1 from public.account_movements am
  where am.description like 'Extra: %' and am.movement_date = date '2026-12-01'
);
