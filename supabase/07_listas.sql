-- =====================================================================
-- Listas: compra habitual y extras (ropa, calzado...). Ejecutar en Supabase > SQL Editor.
-- Es idempotente.
-- =====================================================================
-- Requiere que ya exista account_movements (lo crea 03_cambios_cuotas_cuenta.sql).
do $$
begin
  if to_regclass('public.account_movements') is null then
    raise exception 'Ejecuta antes supabase/03_cambios_cuotas_cuenta.sql (falta la tabla account_movements)';
  end if;
end $$;

create table if not exists public.shopping_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  kind          text not null check (kind in ('compra', 'extra')),
  name          text not null check (length(trim(name)) > 0),
  note          text,
  assigned_to   uuid references auth.users(id) on delete set null,   -- extras: para quién es
  done          boolean not null default false,
  done_on       date,
  movement_id   uuid references public.account_movements(id) on delete set null,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists shopping_items_household_idx on public.shopping_items(household_id);

grant select, insert, update, delete on public.shopping_items to authenticated;
revoke all on public.shopping_items from anon;
alter table public.shopping_items enable row level security;

drop policy if exists "shopping_items_all_members" on public.shopping_items;
create policy "shopping_items_all_members" on public.shopping_items
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
