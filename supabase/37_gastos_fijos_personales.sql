-- 37_gastos_fijos_personales.sql
-- Gastos fijos: además de "Casa" y "Niños", un grupo "Personal" para lo que es de una sola persona al 100 %.
-- La app lo muestra como "Personal <nombre>" (Personal Diego, Personal Florencia), con el nombre actual de cada uno.
-- La persona se guarda en split_member y el reparto siempre es 100 %.
-- Ejecutar en Supabase (SQL Editor) después del archivo 36. Se puede ejecutar dos veces sin problema.

alter table public.house_items drop constraint if exists house_items_group_name_check;
alter table public.house_items add constraint house_items_group_name_check
  check (group_name in ('casa', 'ninos', 'personal'));

-- Un gasto personal siempre es 100 % de una persona del hogar.
alter table public.house_items drop constraint if exists house_items_personal_check;
alter table public.house_items add constraint house_items_personal_check
  check (group_name <> 'personal' or (split_pct = 100 and split_member is not null));
