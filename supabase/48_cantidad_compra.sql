-- 48_cantidad_compra.sql
-- Lista de la compra (versión 157): cantidad de cada producto del supermercado, de x1 a x10.
-- Los botones "- +" al lado del nombre la cambian; x1 no se muestra en la app.
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema; no borra datos.

alter table public.shopping_items
  add column if not exists qty smallint not null default 1;

alter table public.shopping_items drop constraint if exists shopping_items_qty_check;
alter table public.shopping_items
  add constraint shopping_items_qty_check check (qty between 1 and 10);

-- Que la API vea la columna nueva sin esperar.
notify pgrst, 'reload schema';
