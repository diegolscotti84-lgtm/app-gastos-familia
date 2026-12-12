-- =====================================================================
-- Carga de las 6 partidas de deuda del Acuerdo Etapa 1 (48 meses sin intereses).
-- Ejecutar UNA vez en Supabase > SQL Editor, después de schema.sql.
-- Requiere que ya existan el hogar y los dos miembros con nombres "Diego" y "Florencia".
-- Si cambias el primer mes de pago, edítalo después en la app (botón Editar).
-- =====================================================================
do $$
declare
  v_hid uuid;
  v_diego uuid;
  v_flor uuid;
  v_count integer;
begin
  select count(*) into v_count from public.households;
  if v_count <> 1 then
    raise exception 'Se esperaba un único hogar y hay %', v_count;
  end if;
  select id into v_hid from public.households limit 1;

  select user_id into v_diego from public.household_members
    where household_id = v_hid and display_name = 'Diego' limit 1;
  select user_id into v_flor from public.household_members
    where household_id = v_hid and display_name = 'Florencia' limit 1;
  if v_diego is null or v_flor is null then
    raise exception 'Faltan los miembros Diego o Florencia con esos nombres exactos';
  end if;

  -- Partidas compartidas 50/50 (assigned_to null)
  insert into public.debts (household_id, name, total_cents, installments, start_month, assigned_to, paid_by, payment_method, created_by)
  values
    (v_hid, 'Tarjeta ING: tramo compartido (gastos varios comunes)', 230313, 48, '2026-12', null, v_diego, 'Tarjeta ING', v_diego),
    (v_hid, 'Préstamo Regalos Santander (regalos y extras dic-25 / ene-26)', 234760, 48, '2026-12', null, v_diego, 'Préstamo Santander', v_diego),
    (v_hid, 'Efectivo al instante Santander (deuda común)', 25895, 48, '2026-12', null, v_diego, 'Efectivo Santander', v_diego),
    (v_hid, 'Financiación cuotas (campamentos y cumpleaños de los hijos)', 85896, 48, '2026-12', null, v_diego, 'Financiación', v_diego);

  -- Partidas personales de Florencia (100% para ella)
  insert into public.debts (household_id, name, total_cents, installments, start_month, assigned_to, paid_by, payment_method, created_by)
  values
    (v_hid, 'Tarjeta ING: tramo personal de Florencia', 60000, 48, '2026-12', v_flor, v_diego, 'Tarjeta ING', v_diego),
    (v_hid, 'Pasaje padre / operación estética de Florencia', 49648, 48, '2026-12', v_flor, v_diego, 'Adelanto de Diego', v_diego);

  raise notice 'Cargadas 6 partidas de deuda';
end $$;
