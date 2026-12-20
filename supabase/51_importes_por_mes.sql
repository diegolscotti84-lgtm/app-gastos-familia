-- =====================================================================
-- Gastos fijos: importe distinto en cada mes de pago (versión 178).
-- Ejecutar en Supabase > SQL Editor después de 50_apuntar_gastos_de_la_otra_persona.sql. Es idempotente.
-- month_amounts = { "8": 15000, "9": 9500, "10": 9500 } (mes 1-12 -> céntimos).
-- Los meses sin importe propio usan amount_cents, como hasta ahora. null = mismo importe todos los meses.
-- Ejemplo: seguro del hogar anual (frecuencia "anual") pagado en 3 plazos (agosto, septiembre y octubre) con el primero distinto.
-- =====================================================================
alter table public.house_items add column if not exists month_amounts jsonb;

alter table public.house_items drop constraint if exists house_items_month_amounts_check;
alter table public.house_items add constraint house_items_month_amounts_check
  check (month_amounts is null or jsonb_typeof(month_amounts) = 'object');

-- Frecuencia "anual": se paga cada año en los meses marcados (months), con el importe de cada mes.
alter table public.house_items drop constraint if exists house_items_frequency_check;
alter table public.house_items add constraint house_items_frequency_check
  check (frequency in ('mensual', 'bimestral', 'fraccionado', 'anual'));
