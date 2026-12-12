-- =====================================================================
-- Foto del ticket adjunta a cada gasto. Ejecutar en Supabase > SQL Editor
-- después de 12_transferencias_coche.sql. Es idempotente.
-- El bucket "tickets" y sus permisos ya se crearon en 01_schema.sql.
-- =====================================================================
alter table public.account_movements add column if not exists receipt_path text;
