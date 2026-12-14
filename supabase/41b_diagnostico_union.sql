-- =====================================================================
-- Diagnóstico: por qué Florencia no puede unirse al hogar
-- Ejecutar en Supabase > SQL Editor > New query > Run. Solo LEE datos.
-- =====================================================================

-- 1) Quién ocupa ahora las dos plazas del hogar
select m.display_name,
       u.email,
       m.joined_at,
       u.last_sign_in_at
from public.household_members m
join auth.users u on u.id = m.user_id
order by m.joined_at;

-- 2) Estado de la cuenta de Florencia (¿existe?, ¿confirmó el email?, ¿cómo se registró?)
select u.email,
       u.created_at,
       u.email_confirmed_at,          -- vacío = no confirmó el correo: no puede entrar con contraseña
       u.last_sign_in_at,
       u.raw_app_meta_data->'providers' as metodos   -- ["google"] = no tiene contraseña
from auth.users u
where u.email ilike 'florencia%';

-- 3) Cuántos gastos ha registrado cada miembro (para saber qué cuenta se puede liberar sin problema)
select u.email,
       (select count(*) from public.expenses e where e.created_by = u.id or e.paid_by = u.id) as gastos
from public.household_members m
join auth.users u on u.id = m.user_id;
