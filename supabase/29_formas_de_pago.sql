-- 29_formas_de_pago.sql
-- Formas de pago configurables en Ajustes (Domiciliado, Transferencia y las tarjetas).
-- owner = de quién sale el dinero: vacío = cuenta común; si no, la cuenta personal de ese miembro.
-- last4 = últimas 4 cifras de la tarjeta, para elegirla sola al leer un ticket.
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema (solo carga las de partida si no hay ninguna).

create table if not exists public.payment_methods (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  last4          text check (last4 is null or last4 ~ '^\d{4}$'),
  owner          uuid references auth.users(id) on delete set null,
  position       smallint not null default 0,
  created_at     timestamptz not null default now()
);
create index if not exists payment_methods_household_idx on public.payment_methods(household_id);

alter table public.payment_methods enable row level security;

drop policy if exists "payment_methods_all_members" on public.payment_methods;
create policy "payment_methods_all_members" on public.payment_methods
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id());

grant select, insert, update, delete on public.payment_methods to authenticated;
revoke all on public.payment_methods from anon, public;

-- Formas de pago de partida (solo si el hogar aún no tiene ninguna).
do $$
declare
  h uuid;
  diego uuid;
  flor uuid;
begin
  for h in select id from public.households loop
    if exists (select 1 from public.payment_methods where household_id = h) then
      continue;
    end if;
    select user_id into diego from public.household_members
      where household_id = h and display_name ilike 'diego' limit 1;
    select user_id into flor from public.household_members
      where household_id = h and user_id is distinct from diego limit 1;
    insert into public.payment_methods (household_id, name, last4, owner, position) values
      (h, 'Domiciliado', null, null, 1),
      (h, 'Transferencia', null, null, 2),
      (h, 'Tarjeta Personal Diego', '1039', diego, 3),
      (h, 'Tarjeta Personal Florencia', null, flor, 4),
      (h, 'Tarjeta Común Diego', '9086', null, 5),
      (h, 'Tarjeta Común Florencia', '3939', null, 6);
  end loop;
end $$;
