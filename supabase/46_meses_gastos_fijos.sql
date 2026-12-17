-- =====================================================================
-- Gastos fijos: meses del año en que se paga cada gasto (versión 148).
-- Ejecutar en Supabase > SQL Editor después de 45_categoria_charcuteria.sql. Es idempotente.
-- months = lista de meses 1-12 (1 = enero). Vacío (null) = todos los meses, como hasta ahora.
-- =====================================================================
alter table public.house_items add column if not exists months smallint[];

alter table public.house_items drop constraint if exists house_items_months_check;
alter table public.house_items add constraint house_items_months_check
  check (months is null or months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]);
