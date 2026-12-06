-- =====================================================================
-- PASO 2 (aplicar DESPUÉS de desplegar el frontend nuevo que usa las RPC del PASO 1)
--
-- Cierra push_subscriptions: antes cualquiera podía leer (emails, nombres, claves),
-- modificar y borrar todas las suscripciones. Desde ahora, los visitantes solo pueden
-- operar sobre su propia suscripción a través de las funciones RPC.
-- La edge function usa service_role y no se ve afectada.
-- =====================================================================

DROP POLICY IF EXISTS "Anyone can create push subscription" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Anyone can read push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Anyone can delete push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Anyone can update push subscriptions" ON public.push_subscriptions;
