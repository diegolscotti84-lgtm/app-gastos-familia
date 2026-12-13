-- 28_tickets_para_todos.sql
-- 1) Registro de lecturas de tickets hechas por el servidor (función "leer-ticket"),
--    para limitar cuántas se hacen al día por hogar y no gastar de más la clave de Gemini.
-- 2) Foto del ticket también en los pagos de Casa marcados como pagados.
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema.

create table if not exists public.ticket_reads (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  user_id        uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists ticket_reads_household_idx on public.ticket_reads(household_id, created_at);

alter table public.ticket_reads enable row level security;

drop policy if exists "ticket_reads_members" on public.ticket_reads;
create policy "ticket_reads_members" on public.ticket_reads
  for all to authenticated
  using (household_id = public.my_household_id())
  with check (household_id = public.my_household_id() and user_id = auth.uid());

grant select, insert on public.ticket_reads to authenticated;
revoke all on public.ticket_reads from anon, public;

alter table public.house_payments add column if not exists receipt_path text;
