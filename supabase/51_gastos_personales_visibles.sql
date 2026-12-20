-- 51_gastos_personales_visibles.sql
-- Los gastos extra personales (con la tarjeta de una persona y 100 % suyos) los ven los dos miembros del hogar.
-- Cambiarlos o borrarlos sigue siendo solo para su dueño (member_id) o para quien los apuntó (created_by).
-- En Gastos Extra, la casilla "Ocultar personales de ..." los esconde en ese dispositivo.
-- Los gastos fijos personales con el ojito cerrado (house_items.hidden) siguen ocultos: este archivo no los toca.
-- Ejecutar en Supabase (SQL Editor) después del archivo 50. Se puede ejecutar dos veces sin problema.

drop policy if exists "movements_select" on public.account_movements;
create policy "movements_select" on public.account_movements
  for select to authenticated
  using (household_id = public.my_household_id());
