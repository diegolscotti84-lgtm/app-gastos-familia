-- =====================================================================
-- Arreglo de permisos: "permission denied for table household_members".
-- Da al rol "authenticated" (usuarios con sesión) acceso a las tablas de la app.
-- El acceso real sigue limitado por RLS: cada uno solo ve su hogar.
-- Es seguro ejecutarlo varias veces.
-- =====================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.households,
  public.household_members, public.children, public.expenses,
  public.settlements, public.debts, public.debt_payments to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.households, public.household_members, public.children,
  public.expenses, public.settlements, public.debts, public.debt_payments from anon;
