-- =====================================================================
-- Compra habitual: productos que más se repiten en los tickets de Lidl (2026).
-- Entran como "no pendientes" (abajo). Desmárcalos para que suban a pendientes.
-- Son editables en la app. Es idempotente: no duplica los que ya existen.
-- =====================================================================
do $$
declare
  v_hid uuid;
  v_count integer;
begin
  select count(*) into v_count from public.households;
  if v_count <> 1 then
    raise notice 'Hay % hogares; este script se omite', v_count;
    return;
  end if;
  select id into v_hid from public.households limit 1;

  insert into public.shopping_items (household_id, kind, name, done)
  select v_hid, 'compra', n, true
  from unnest(array[
    'Leche semidesnatada', 'Pan de molde blanco', 'Pan de molde integral', 'Huevos (12)',
    'Yogur natural', 'Plátanos', 'Manzanas', 'Naranjas', 'Patatas', 'Calabaza', 'Cebolla',
    'Tomate triturado', 'Zumo de melocotón y uva', 'Cereales o muesli', 'Papel higiénico',
    'Pechuga de pavo', 'Hamburguesas de vacuno', 'Jamón serrano', 'Queso rallado (mozzarella)',
    'Galletas', 'Arroz vaporizado', 'Harina de trigo', 'Yerba mate', 'Pan hot dog', 'Agua mineral'
  ]) as n
  where not exists (
    select 1 from public.shopping_items s
    where s.household_id = v_hid and s.kind = 'compra' and s.name = n
  );
end $$;
