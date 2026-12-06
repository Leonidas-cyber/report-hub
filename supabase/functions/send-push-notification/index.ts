import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.6';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const normalizeMonth = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return v || null;
};

const getPreviousMonthAndYear = (baseDate = new Date()): { month: string; year: number } => {
  const months = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];

  const m = baseDate.getMonth();
  const y = baseDate.getFullYear();

  if (m === 0) return { month: months[11], year: y - 1 };
  return { month: months[m - 1], year: y };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 405,
      },
    );
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')!;
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')!;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json().catch(() => ({}));
    const testMode = Boolean(body?.testMode);
    const testEndpoint = typeof body?.endpoint === 'string' ? body.endpoint : null;

    const message = typeof body?.message === 'string' && body.message.trim().length > 0
      ? body.message.trim()
      : '¡Recordatorio: Envía tu informe mensual de servicio!';

    let targetMonth = normalizeMonth(body?.targetMonth);
    let targetYear = Number.isFinite(Number(body?.targetYear)) ? Number(body.targetYear) : null;

    // Safety default: if admin broadcast doesn't pass target period,
    // use previous month automatically to avoid reminding users who already submitted.
    if (!testMode && (!targetMonth || !targetYear)) {
      const fallback = getPreviousMonthAndYear();
      targetMonth = targetMonth || fallback.month;
      targetYear = targetYear || fallback.year;
    }

    if (!vapidPublicKey || !vapidPrivateKey) {
      throw new Error('VAPID keys not configured');
    }

    webpush.setVapidDetails(
      'mailto:admin@congregacion.com',
      vapidPublicKey,
      vapidPrivateKey,
    );

    const jsonResponse = (payload: unknown, status: number) =>
      new Response(JSON.stringify(payload), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status,
      });

    if (testMode) {
      // El modo prueba SOLO puede apuntar a una suscripción concreta (el endpoint es secreto
      // y solo lo conoce ese navegador). Antes, sin endpoint, enviaba a TODAS las suscripciones.
      if (!testEndpoint) {
        return jsonResponse({ error: 'testMode requires an endpoint' }, 400);
      }
    } else {
      // Broadcast: solo administradores. Un header Authorization cualquiera (incluida la anon key
      // pública) NO basta: se valida el JWT y que el usuario exista en admin_profiles.
      const authHeader = req.headers.get('authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!token) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      const userId = userData?.user?.id;
      if (userError || !userId) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const { data: adminRow, error: adminError } = await supabase
        .from('admin_profiles')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();

      if (adminError || !adminRow) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
    }

    // Get subscriptions
    let query = supabase.from('push_subscriptions').select('*');

    if (testMode && testEndpoint) {
      query = query.eq('endpoint', testEndpoint);
    }
    // En broadcast, no enviar a dispositivos dados de baja
    if (!testMode) {
      query = query.neq('is_active', false);
    }

    const { data: subscriptions, error: subscriptionsError } = await query;

    if (subscriptionsError) {
      throw subscriptionsError;
    }

    if (!subscriptions || subscriptions.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          sent: 0,
          total: 0,
          failed: 0,
          skipped: 0,
          message: testMode ? 'Test subscription not found' : 'No subscriptions found',
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200,
        },
      );
    }

    // Filter by report period only for broadcast reminders
    const eligibleSubscriptions = subscriptions.filter((sub: any) => {
      if (testMode) return true;

      // Respect explicit unsubscribed devices
      if (sub?.is_active === false) return false;

      if (!targetMonth || !targetYear) return true;

      const lastMonth = normalizeMonth(sub.last_report_month);
      const lastYear = Number.isFinite(Number(sub.last_report_year))
        ? Number(sub.last_report_year)
        : null;

      return !(lastMonth === targetMonth && lastYear === targetYear);
    });

    let sent = 0;
    let failed = 0;

    const payload = JSON.stringify({
      title: testMode ? 'Prueba de Notificación' : 'Recordatorio de Informe',
      body: message,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      url: '/',
    });

    for (const subscription of eligibleSubscriptions) {
      const p256dh = subscription.keys_p256dh ?? subscription.p256dh;
      const auth = subscription.keys_auth ?? subscription.auth;

      if (!subscription.endpoint || !p256dh || !auth) {
        failed++;
        console.error('Invalid subscription payload (missing endpoint/keys):', subscription?.id);
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh, auth },
          },
          payload,
        );
        sent++;
      } catch (error: any) {
        failed++;
        console.error(`Failed to send notification to ${subscription.endpoint}:`, error?.message || error);

        // Remove invalid subscriptions
        if (error?.statusCode === 410 || error?.statusCode === 404) {
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('id', subscription.id);
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        sent,
        failed,
        total: subscriptions.length,
        skipped: subscriptions.length - eligibleSubscriptions.length,
        testMode,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      },
    );
  } catch (error: any) {
    console.error('Error sending push notifications:', error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Unknown error' }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      },
    );
  }
});
