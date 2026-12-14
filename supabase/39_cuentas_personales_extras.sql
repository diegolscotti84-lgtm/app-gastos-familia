-- 39_cuentas_personales_extras.sql
-- Gastos Extra por cuenta: Cuenta común (Santander), Tarjeta ING de Diego o Tarjeta ING de Florencia.
-- La cuenta se guarda en account_movements.member_id: vacío = cuenta común; un miembro = su tarjeta personal.
-- No añade columnas: ordena los gastos extra que ya estaban guardados.
--
-- Hasta ahora, al apuntar un gasto extra a mano salía por defecto el nombre de quien lo apuntaba,
-- aunque se pagara con la cuenta común. Como todos los extras guardados hasta hoy son de la cuenta común,
-- este archivo los pasa a "Cuenta común", salvo los que tienen como forma de pago una tarjeta personal
-- (forma de pago con "De qué cuenta sale" = la cuenta de una persona en Ajustes): esos van a esa persona.
-- Solo toca los extras creados antes de la versión 108 (14/12/2026); los nuevos no se cambian.
--
-- Ejecutar en Supabase (SQL Editor) después del archivo 38. Se puede ejecutar dos veces sin problema.

-- 1) Vista previa (opcional): qué gastos cambian de cuenta. Selecciona solo este bloque y pulsa Run para verlo.
select m.movement_date as fecha,
       m.description as concepto,
       m.amount_cents / 100.0 as euros,
       m.payment_method as forma_de_pago,
       coalesce(antes.display_name, 'Cuenta común') as cuenta_antes,
       coalesce(despues.display_name, 'Cuenta común') as cuenta_despues
from public.account_movements m
left join public.payment_methods pm
  on pm.household_id = m.household_id and pm.name = m.payment_method
left join public.household_members antes
  on antes.household_id = m.household_id and antes.user_id = m.member_id
left join public.household_members despues
  on despues.household_id = m.household_id and despues.user_id = pm.owner
where m.kind = 'salida'
  and m.created_at < '2026-12-14 07:30:00+00'
  and m.member_id is distinct from pm.owner
order by m.movement_date;

-- 2) Cambio: cada extra guardado pasa a la cuenta de su forma de pago (sin forma de pago o sin dueño = cuenta común).
update public.account_movements m
set member_id = (
  select pm.owner from public.payment_methods pm
  where pm.household_id = m.household_id and pm.name = m.payment_method
  limit 1
)
where m.kind = 'salida'
  and m.created_at < '2026-12-14 07:30:00+00'
  and m.member_id is distinct from (
    select pm.owner from public.payment_methods pm
    where pm.household_id = m.household_id and pm.name = m.payment_method
    limit 1
  );

-- Índice para filtrar los extras por cuenta.
create index if not exists account_movements_member_idx on public.account_movements(household_id, member_id);
