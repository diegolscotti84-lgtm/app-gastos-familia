-- =====================================================================
-- Supermercado: se añaden los tickets uno a uno y se ve lo que queda hasta el presupuesto.
-- Ejecutar en Supabase > SQL Editor. Es idempotente.
-- =====================================================================
alter table public.house_items add column if not exists tickets boolean not null default false;
alter table public.account_movements add column if not exists house_item_id uuid
  references public.house_items(id) on delete set null;

update public.house_items set tickets = true where name = 'Supermercado';
