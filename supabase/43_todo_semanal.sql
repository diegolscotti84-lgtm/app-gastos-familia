-- 43_todo_semanal.sql
-- Lista To-Do de la agenda: cosas pendientes de la semana (ej: "Hacer bizum por regalo amigo Nacho").
-- Cada tarea se marca como hecha con un check; las hechas pasan al histórico.
-- La ven y la editan los dos miembros del hogar.
--
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema: no borra datos.

create table if not exists public.todo_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  name          text not null check (length(trim(name)) > 0),
  done          boolean not null default false,
  done_on       date,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists todo_items_household_idx on public.todo_items(household_id);

grant select, insert, update, delete on public.todo_items to authenticated;
revoke all on public.todo_items from anon;
alter table public.todo_items enable row level security;

drop policy if exists "todo_items_all_members" on public.todo_items;
create policy "todo_items_all_members" on public.todo_items
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());
