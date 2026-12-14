-- 38_seed_gastos_personales.sql
-- Gastos fijos personales (100 % de cada uno), mensuales desde diciembre de 2026.
-- Incluye el cambio del archivo 37 (por si aún no se ha ejecutado).
-- Busca a Diego y a Florencia por su nombre en la app; no hace falta escribir ningún id.
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces: no duplica gastos.

alter table public.house_items drop constraint if exists house_items_group_name_check;
alter table public.house_items add constraint house_items_group_name_check
  check (group_name in ('casa', 'ninos', 'personal'));
alter table public.house_items drop constraint if exists house_items_personal_check;
alter table public.house_items add constraint house_items_personal_check
  check (group_name <> 'personal' or (split_pct = 100 and split_member is not null));

do $$
declare
  v_hid   uuid;
  v_diego uuid;
  v_flor  uuid;
begin
  select m.household_id, m.user_id into v_hid, v_diego
    from public.household_members m
   where m.display_name ilike 'Diego%'
   limit 1;
  if v_diego is null then raise exception 'No encuentro a Diego en household_members (display_name)'; end if;

  select m.user_id into v_flor
    from public.household_members m
   where m.household_id = v_hid and m.display_name ilike 'Flor%'
   limit 1;
  if v_flor is null then raise exception 'No encuentro a Florencia en el mismo hogar que Diego'; end if;

  insert into public.house_items (household_id, name, group_name, amount_cents, split_pct, split_member, frequency, start_month)
  select v_hid, x.name, 'personal', x.cents, 100, x.who, 'mensual', '2026-12'
    from (values
      -- Personal Florencia
      ('Seguro médico Sanitas',           8545, v_flor),
      ('Copago Sanitas (Extra)',          3400, v_flor),
      ('Extra Sanitas',                   1242, v_flor),
      ('Seguro Vida Santander Florencia', 5644, v_flor),
      -- Personal Diego
      ('Seguro Vida Planeta Diego',       4082, v_diego)
    ) as x(name, cents, who)
   where not exists (
     select 1 from public.house_items h
      where h.household_id = v_hid and h.name = x.name);

  raise notice 'Gastos personales listos';
end;
$$;
