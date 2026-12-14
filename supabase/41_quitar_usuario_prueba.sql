-- =====================================================================
-- Quitar del hogar al 2º usuario (el de prueba) para que Florencia pueda unirse.
-- Saca de la lista de miembros a la cuenta que NO creó el hogar.
-- NO borra gastos, pagos ni la cuenta en Authentication.
-- Ejecutar en Supabase > SQL Editor > New query > Run.
-- =====================================================================

-- PASO A (solo mira): comprueba que la cuenta marcada "SALE" es la de prueba.
select u.email,
       m.display_name,
       case when m.user_id = h.created_by then 'SE QUEDA (creó el hogar)' else 'SALE' end as que_pasa
from public.household_members m
join public.households h on h.id = m.household_id
join auth.users u on u.id = m.user_id;

-- PASO B: si el paso A es correcto, borra el comentario "--" de las 3 líneas
-- siguientes y vuelve a pulsar Run.
-- delete from public.household_members m
-- using public.households h
-- where h.id = m.household_id and m.user_id <> h.created_by and (select count(*) from public.household_members) = 2;
