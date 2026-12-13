-- 17_pagos_casa_en_gastos.sql
-- Los pagos de Casa y niños aparecen en Gastos (fuente única: house_payments).
-- Si el pago lo hizo un miembro con su dinero, la diferencia con el otro se guarda en debt_ledger
-- enlazada al pago: al deshacer el pago (borrar house_payments) la diferencia se borra sola.
-- Ejecutar después del archivo 16.

alter table public.debt_ledger
  add column if not exists house_payment_id uuid references public.house_payments(id) on delete cascade;

create index if not exists debt_ledger_house_payment_idx on public.debt_ledger(house_payment_id);
