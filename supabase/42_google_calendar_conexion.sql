-- 42_google_calendar_conexion.sql
-- Para que Google Calendar no pida permisos cada vez.
-- Google da un permiso de 1 hora (access token) y un permiso largo (refresh token) para renovarlo.
-- Esta tabla guarda el permiso largo de cada persona. Solo la lee la función "google-calendar" del servidor
-- (con la clave de servicio): desde la app y desde el navegador no se puede leer ni escribir.
--
-- Ejecutar en Supabase (SQL Editor). Se puede ejecutar dos veces sin problema.

create table if not exists public.google_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);

alter table public.google_tokens enable row level security;
-- Sin políticas: nadie con sesión normal puede ver ni tocar esta tabla.
revoke all on public.google_tokens from anon, authenticated;
