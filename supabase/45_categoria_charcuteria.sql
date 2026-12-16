-- =====================================================================
-- Lista de la compra: nueva categoría "Charcutería" (versión 141).
-- Ejecutar en Supabase > SQL Editor después de 44_agenda_citas_cumples.sql. Es idempotente.
-- Las categorías de la compra son texto (columna category de 14_categoria_compra.sql):
-- este script solo pasa a Charcutería el jamón, el jamón cocido y los fiambres ya guardados.
-- La app (v141) ya pone Charcutería sola a los productos nuevos de este tipo.
-- =====================================================================
update public.shopping_items
set category = 'Charcutería'
where kind = 'compra'
  and coalesce(category, '') <> 'Charcutería'
  and (
    name ilike '%jamón%' or name ilike '%jamon%'
    or name ilike '%fiambre%'
    or name ilike '%salchichón%' or name ilike '%salchichon%'
    or name ilike '%fuet%' or name ilike '%mortadela%'
    or name ilike '%chopped%' or name ilike '%salami%'
  );
