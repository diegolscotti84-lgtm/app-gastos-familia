-- Enlaza un gasto extra con una aportación a una deuda (versión 236).
-- Ejecutar en Supabase > SQL Editor. Es idempotente.
-- Un gasto extra que se descuenta de una deuda (p. ej. la cuota del préstamo) guarda aquí su aportación.
-- Si se borra el gasto extra, se borra también su aportación.
alter table public.debt_payments
  add column if not exists movement_id uuid references public.account_movements(id) on delete cascade;
create index if not exists debt_payments_movement_idx on public.debt_payments(movement_id);
notify pgrst, 'reload schema';
