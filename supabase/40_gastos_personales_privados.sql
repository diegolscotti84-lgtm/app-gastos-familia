-- 40_gastos_personales_privados.sql
-- Gastos personales privados (lo ocultado no lo ve la otra persona ni en la app ni pidiéndolo a la base de datos):
-- * Gastos extra: uno pagado con la tarjeta personal de una persona y 100 % suyo solo lo ve esa persona. Siempre.
-- * Gastos fijos del grupo "Personal": su dueño elige con el ojito si la otra persona lo ve (por defecto, sí).
--   Si un gasto fijo oculto se paga desde la cuenta común, la otra persona sigue viendo ese pago (sin el nombre)
--   para que el saldo del Santander cuadre para los dos.
-- Los gastos compartidos siguen visibles para los dos.
--
-- Un gasto es privado cuando: es un gasto (salida), lo pagó una persona con su tarjeta (member_id),
-- el reparto no está "a determinar" y es 100 % de quien lo pagó.
-- Si después se cambia la cuenta o el reparto (por ejemplo a 50 / 50), vuelve a verse para los dos.
--
-- Ejecutar en Supabase (SQL Editor) después del archivo 39. Se puede ejecutar dos veces sin problema.

-- 1) Columna calculada sola (no se escribe desde la app): true = gasto privado de member_id.
alter table public.account_movements add column if not exists is_private boolean
  generated always as (
    kind = 'salida'
    and member_id is not null
    and not coalesce(split_tbd, false)
    and (
      (split_pct = 100 and split_member = member_id)
      or (split_pct = 0 and split_member is not null and split_member <> member_id)
    )
  ) stored;

-- 2) Permisos: lo compartido, para todo el hogar; lo privado, solo para quien lo pagó.
drop policy if exists "movements_all_members" on public.account_movements;
drop policy if exists "movements_select" on public.account_movements;
drop policy if exists "movements_insert" on public.account_movements;
drop policy if exists "movements_update" on public.account_movements;
drop policy if exists "movements_delete" on public.account_movements;

create policy "movements_select" on public.account_movements
  for select to authenticated
  using (household_id = public.my_household_id() and (not is_private or member_id = auth.uid()));

-- No se puede guardar un gasto privado a nombre de la otra persona.
create policy "movements_insert" on public.account_movements
  for insert to authenticated
  with check (household_id = public.my_household_id() and (not is_private or member_id = auth.uid()));

create policy "movements_update" on public.account_movements
  for update to authenticated
  using (household_id = public.my_household_id() and (not is_private or member_id = auth.uid()))
  with check (household_id = public.my_household_id() and (not is_private or member_id = auth.uid()));

create policy "movements_delete" on public.account_movements
  for delete to authenticated
  using (household_id = public.my_household_id() and (not is_private or member_id = auth.uid()));

-- 3) Gastos fijos personales: ojito para ocultarlos a la otra persona.
alter table public.house_items add column if not exists hidden boolean not null default false;
alter table public.house_items drop constraint if exists house_items_hidden_check;
alter table public.house_items add constraint house_items_hidden_check
  check (not hidden or group_name = 'personal');

drop policy if exists "house_items_all_members" on public.house_items;
drop policy if exists "house_items_select" on public.house_items;
drop policy if exists "house_items_insert" on public.house_items;
drop policy if exists "house_items_update" on public.house_items;
drop policy if exists "house_items_delete" on public.house_items;

create policy "house_items_select" on public.house_items
  for select to authenticated
  using (household_id = public.my_household_id() and (not hidden or split_member = auth.uid()));

create policy "house_items_insert" on public.house_items
  for insert to authenticated
  with check (household_id = public.my_household_id() and (not hidden or split_member = auth.uid()));

create policy "house_items_update" on public.house_items
  for update to authenticated
  using (household_id = public.my_household_id() and (not hidden or split_member = auth.uid()))
  with check (household_id = public.my_household_id() and (not hidden or split_member = auth.uid()));

create policy "house_items_delete" on public.house_items
  for delete to authenticated
  using (household_id = public.my_household_id() and (not hidden or split_member = auth.uid()));

-- Pagos, cuotas y transferencias de un gasto fijo oculto: solo para su dueño
-- (salvo los pagos hechos desde la cuenta común, que ven los dos).
drop policy if exists "house_payments_all_members" on public.house_payments;
create policy "house_payments_all_members" on public.house_payments
  for all to authenticated
  using (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id))
  with check (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id));

-- Ver (no cambiar) los pagos desde la cuenta común aunque el gasto fijo esté oculto.
drop policy if exists "house_payments_select_common" on public.house_payments;
create policy "house_payments_select_common" on public.house_payments
  for select to authenticated
  using (household_id = public.my_household_id() and paid_by is null);

drop policy if exists "house_schedule_all_members" on public.house_schedule;
create policy "house_schedule_all_members" on public.house_schedule
  for all to authenticated
  using (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id))
  with check (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id));

drop policy if exists "transfer_picks_all_members" on public.transfer_picks;
create policy "transfer_picks_all_members" on public.transfer_picks
  for all to authenticated
  using (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id))
  with check (household_id = public.my_household_id()
    and exists (select 1 from public.house_items h where h.id = item_id));

-- 4) Comprobación (opcional): cuántos gastos privados tiene cada uno.
select coalesce(hm.display_name, '?') as persona, count(*) as gastos_privados
from public.account_movements m
left join public.household_members hm on hm.household_id = m.household_id and hm.user_id = m.member_id
where m.is_private
group by 1;
