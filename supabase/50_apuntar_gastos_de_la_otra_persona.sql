-- 50_apuntar_gastos_de_la_otra_persona.sql
-- Permite apuntar un gasto privado a nombre de la otra persona (por ejemplo, una comisión de su tarjeta
-- que ella no ha apuntado). Un gasto privado lo ven su dueño (member_id) y quien lo apuntó (created_by).
-- Ejecutar en Supabase (SQL Editor) después del archivo 49. Se puede ejecutar dos veces sin problema.

drop policy if exists "movements_select" on public.account_movements;
drop policy if exists "movements_insert" on public.account_movements;
drop policy if exists "movements_update" on public.account_movements;
drop policy if exists "movements_delete" on public.account_movements;

create policy "movements_select" on public.account_movements
  for select to authenticated
  using (household_id = public.my_household_id()
    and (not is_private or member_id = auth.uid() or created_by = auth.uid()));

create policy "movements_insert" on public.account_movements
  for insert to authenticated
  with check (household_id = public.my_household_id()
    and (not is_private or member_id = auth.uid() or created_by = auth.uid()));

create policy "movements_update" on public.account_movements
  for update to authenticated
  using (household_id = public.my_household_id()
    and (not is_private or member_id = auth.uid() or created_by = auth.uid()))
  with check (household_id = public.my_household_id()
    and (not is_private or member_id = auth.uid() or created_by = auth.uid()));

create policy "movements_delete" on public.account_movements
  for delete to authenticated
  using (household_id = public.my_household_id()
    and (not is_private or member_id = auth.uid() or created_by = auth.uid()));
