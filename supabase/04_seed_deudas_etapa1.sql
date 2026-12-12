-- =====================================================================
-- Carga de las 6 partidas de deuda del Acuerdo Etapa 1 (48 meses sin intereses)
-- y fija las aportaciones mensuales (Diego 2.001,17 € y Florencia 1.399,30 €).
-- Primer mes de cada cuota: 2026-01 (48 meses hasta dic 2029). Revísalo en la app.
-- Ejecutar en Supabase > SQL Editor, después de 01_schema.sql Y de crear el hogar en la app.
-- Es seguro repetirlo: si ya hay partidas, no añade más.
-- Requiere el hogar creado por Diego y una segunda cuenta unida con el código de invitación.
-- Florencia = la otra cuenta. Cuando ella use su propia cuenta, se reasigna en la app (Editar).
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
  if v_count = 0 then
    raise exception 'Primero crea el hogar en la app (entra, crea el hogar y une a Florencia) y vuelve a ejecutar este script';
  end if;
  if v_count > 1 then
    raise exception 'Hay % hogares. Este script solo sirve con uno', v_count;
  end if;
  select id into v_hid from public.households limit 1;

  -- Aportaciones mensuales a la cuenta común según el acuerdo (idempotente)
  update public.household_members set monthly_contribution_cents = 200117
    where user_id = v_diego;
  update public.household_members set monthly_contribution_cents = 139930
    where user_id = v_flor;

  -- Idempotente: si ya hay partidas, no las duplica.
  select count(*) into v_count from public.debts where household_id = v_hid;
  if v_count > 0 then
    raise notice 'Ya hay % partidas en el hogar; no se cargan de nuevo', v_count;
    return;
  end if;

  -- Diego = quien creó el hogar; Florencia = el otro miembro. No depende de los nombres.
  select created_by into v_diego from public.households where id = v_hid;
  select user_id into v_flor from public.household_members
    where household_id = v_hid and user_id <> v_diego limit 1;
  if v_diego is null or v_flor is null then
    raise exception 'Hacen falta dos miembros en el hogar (tú y la otra cuenta)';
  end if;

  -- Partidas compartidas 50/50 (assigned_to null)
  insert into public.debts (household_id, name, total_cents, installments, start_month, assigned_to, paid_by, payment_method, created_by)
  values
    (v_hid, 'Tarjeta ING: tramo compartido (gastos varios comunes)', 230313, 48, '2026-01', null, v_diego, 'Tarjeta ING', v_diego),
    (v_hid, 'Préstamo Regalos Santander (regalos y extras dic-25 / ene-26)', 234760, 48, '2026-01', null, v_diego, 'Préstamo Santander', v_diego),
    (v_hid, 'Efectivo al instante Santander (deuda común)', 25895, 48, '2026-01', null, v_diego, 'Efectivo Santander', v_diego),
    (v_hid, 'Financiación cuotas (campamentos y cumpleaños de los hijos)', 85896, 48, '2026-01', null, v_diego, 'Financiación', v_diego);

  -- Partidas personales de Florencia (100% para ella)
  insert into public.debts (household_id, name, total_cents, installments, start_month, assigned_to, paid_by, payment_method, created_by)
  values
    (v_hid, 'Tarjeta ING: tramo personal de Florencia', 60000, 48, '2026-01', v_flor, v_diego, 'Tarjeta ING', v_diego),
    (v_hid, 'Pasaje padre / operación estética de Florencia', 49648, 48, '2026-01', v_flor, v_diego, 'Adelanto de Diego', v_diego);

  raise notice 'Cargadas 6 partidas de deuda';
end $$;
