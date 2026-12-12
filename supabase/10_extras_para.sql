-- =====================================================================
-- Extras: para quién es (Casa, Hijo 1, Hijo 2 o Hijo 3). Ejecutar en Supabase > SQL Editor.
-- Es idempotente. Los extras que ya existían pasan a "Casa".
-- =====================================================================
alter table public.shopping_items add column if not exists for_who text not null default 'casa'
  check (for_who in ('casa', 'hijo1', 'hijo2', 'hijo3'));
