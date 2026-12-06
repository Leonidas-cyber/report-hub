-- =====================================================================
-- PASO 1 (aplicar ANTES de desplegar el frontend nuevo; es compatible con el frontend viejo)
--
-- 1) Funciones RPC para que visitantes anónimos gestionen SOLO su propia suscripción push
--    (el endpoint es una URL secreta de cada navegador). Esto permite, en el PASO 2, cerrar la
--    tabla push_subscriptions, que hoy es legible/editable/borrable por cualquiera.
-- 2) attendance_records: las políticas originales no tenían "TO authenticated", así que
--    aplicaban a PUBLIC (cualquier visitante podía leer, editar y borrar asistencia).
--    El formulario y las estadísticas solo se usan en /admin.
-- =====================================================================

-- ---------- 1) RPCs de suscripción push ----------

CREATE OR REPLACE FUNCTION public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
  v_name  text := nullif(trim(coalesce(p_name, '')), '');
BEGIN
  IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR length(p_endpoint) > 2048 THEN
    RAISE EXCEPTION 'Invalid endpoint';
  END IF;
  IF coalesce(p_p256dh, '') = '' OR coalesce(p_auth, '') = '' THEN
    RAISE EXCEPTION 'Invalid keys';
  END IF;

  INSERT INTO public.push_subscriptions
    (endpoint, keys_p256dh, keys_auth, subscriber_name, subscriber_name_norm, user_email, is_active)
  VALUES
    (p_endpoint, p_p256dh, p_auth, v_name, lower(v_name), v_email, true)
  ON CONFLICT (endpoint) DO UPDATE SET
    keys_p256dh          = excluded.keys_p256dh,
    keys_auth            = excluded.keys_auth,
    subscriber_name      = coalesce(excluded.subscriber_name, public.push_subscriptions.subscriber_name),
    subscriber_name_norm = coalesce(excluded.subscriber_name_norm, public.push_subscriptions.subscriber_name_norm),
    user_email           = coalesce(excluded.user_email, public.push_subscriptions.user_email),
    is_active            = true;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_push_subscription_active(p_endpoint text, p_active boolean)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.push_subscriptions
  SET is_active = p_active
  WHERE endpoint = p_endpoint;
$$;

CREATE OR REPLACE FUNCTION public.get_push_subscription_active(p_endpoint text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT is_active FROM public.push_subscriptions WHERE endpoint = p_endpoint LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.mark_push_subscription_reported(
  p_endpoint text,
  p_month text,
  p_year integer,
  p_name text DEFAULT NULL
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.push_subscriptions
  SET last_report_month      = lower(trim(p_month)),
      last_report_year       = p_year,
      last_report_updated_at = now(),
      subscriber_name        = coalesce(nullif(trim(coalesce(p_name, '')), ''), subscriber_name),
      subscriber_name_norm   = coalesce(nullif(lower(trim(coalesce(p_name, ''))), ''), subscriber_name_norm)
  WHERE endpoint = p_endpoint;
$$;

REVOKE ALL ON FUNCTION public.upsert_push_subscription(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_push_subscription_active(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_push_subscription_active(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_push_subscription_reported(text, text, integer, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.upsert_push_subscription(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_push_subscription_active(text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_push_subscription_active(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_push_subscription_reported(text, text, integer, text) TO anon, authenticated;

-- Lectura de suscripciones para administradores (p. ej. recordatorio por user_email)
DROP POLICY IF EXISTS "Admins can read push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Admins can read push subscriptions"
ON public.push_subscriptions
FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

-- ---------- 2) attendance_records solo para administradores ----------

DROP POLICY IF EXISTS "Anyone can insert attendance records" ON public.attendance_records;
DROP POLICY IF EXISTS "Authenticated can read attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Authenticated can update attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Authenticated can delete attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Admins can insert attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Admins can read attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Admins can update attendance" ON public.attendance_records;
DROP POLICY IF EXISTS "Admins can delete attendance" ON public.attendance_records;

CREATE POLICY "Admins can insert attendance"
ON public.attendance_records FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

CREATE POLICY "Admins can read attendance"
ON public.attendance_records FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

CREATE POLICY "Admins can update attendance"
ON public.attendance_records FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));

CREATE POLICY "Admins can delete attendance"
ON public.attendance_records FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.admin_profiles ap WHERE ap.user_id = auth.uid()));
