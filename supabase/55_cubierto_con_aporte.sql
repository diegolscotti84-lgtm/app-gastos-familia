-- Pagos de gastos fijos personales: "pagado con la cuenta común, con el aporte de su dueño" (versión 224).
-- Ejecutar en Supabase > SQL Editor después de 54_no_aplica_este_mes.sql. Es idempotente.
-- true = su dueño ya puso ese dinero en la cuenta común: no sale el aviso naranja. No cambia ningún importe.
alter table public.house_payments add column if not exists own_contribution boolean not null default false;
notify pgrst, 'reload schema';
