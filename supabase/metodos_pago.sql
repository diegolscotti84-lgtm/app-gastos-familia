-- =====================================================================
-- Forma de pago en la cuenta común (extras). Ejecutar en Supabase > SQL Editor. Es idempotente.
-- =====================================================================
alter table public.account_movements add column if not exists payment_method text;
