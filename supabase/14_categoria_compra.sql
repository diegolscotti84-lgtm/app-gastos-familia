-- =====================================================================
-- Compra habitual: categoría del producto (pasillos del supermercado).
-- Ejecutar en Supabase > SQL Editor después de 13_ticket_foto.sql. Es idempotente.
-- La app asigna la categoría sola al crear o renombrar, y puedes cambiarla.
-- =====================================================================
alter table public.shopping_items add column if not exists category text;
