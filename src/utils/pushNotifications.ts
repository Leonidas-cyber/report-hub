import { supabase } from '@/integrations/supabase/client';

interface PushSubscriptionData {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

let currentSubscription: PushSubscriptionData | null = null;
let currentUserEmail: string | null = null;

const monthKey = (month: string, year: number) => `${year}-${month.toLowerCase()}`;
const submittedCacheKey = (email: string, month: string, year: number) =>
  `report-submitted:${email}:${monthKey(month, year)}`;

const normalizeEmail = (email?: string | null) => (email || '').trim().toLowerCase() || null;
const normalizeMonth = (m: string | null | undefined) => (m || '').trim().toLowerCase();

const PUSH_STATUS_EVENT = 'push-subscription-status-changed';

const emitPushStatusChanged = (subscribed: boolean) => {
  try {
    window.dispatchEvent(
      new CustomEvent(PUSH_STATUS_EVENT, {
        detail: { subscribed },
      }),
    );
  } catch {
    // ignore dispatch errors
  }
};

const getSafeCurrentUserEmail = async (): Promise<string | null> => {
  if (currentUserEmail) return currentUserEmail;

  try {
    const { data } = await supabase.auth.getUser();
    const email = normalizeEmail(data?.user?.email ?? null);
    if (email) currentUserEmail = email;
    return email;
  } catch {
    return null;
  }
};

// ---- Public helpers used by Index.tsx ----
export const setCurrentUser = (email: string | null) => {
  currentUserEmail = normalizeEmail(email);
};

export const clearCurrentUser = () => {
  currentUserEmail = null;
};

export const shouldShowReminderForMonth = async (month: string, year: number): Promise<boolean> => {
  const email = await getSafeCurrentUserEmail();
  const monthNorm = normalizeMonth(month);
  if (!email) return true;

  // Fast local cache to avoid flicker after submit
  try {
    if (localStorage.getItem(submittedCacheKey(email, monthNorm, year)) === '1') return false;
  } catch {
    // ignore storage errors
  }

  // Prefer user_email/is_active if schema has it. If not available, fail-open.
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('last_report_month,last_report_year,user_email,is_active')
    .eq('user_email', email)
    .eq('is_active', true);

  if (error) {
    console.warn('shouldShowReminderForMonth fallback (schema/policy):', error.message);
    return true;
  }

  const alreadyReported = (data ?? []).some(
    (row: any) => normalizeMonth(row?.last_report_month) === monthNorm && Number(row?.last_report_year) === year,
  );

  if (alreadyReported) {
    try {
      localStorage.setItem(submittedCacheKey(email, monthNorm, year), '1');
    } catch {
      // ignore storage errors
    }
    return false;
  }

  return true;
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  if (!('Notification' in window)) {
    console.log('This browser does not support notifications');
    return false;
  }

  const permission = await Notification.requestPermission();
  return permission === 'granted';
};

export const getVapidPublicKey = async (): Promise<string | null> => {
  // 1) Preferred: frontend env
  const envKey = (import.meta as any)?.env?.VITE_VAPID_PUBLIC_KEY as string | undefined;
  if (envKey && envKey.trim().length > 0) return envKey.trim();

  // 2) Fallback: edge function that exposes ONLY the public key
  try {
    const { data, error } = await supabase.functions.invoke('get-vapid-public-key', {
      body: {},
    });

    if (!error && typeof (data as any)?.publicKey === 'string' && (data as any).publicKey.trim().length > 0) {
      return (data as any).publicKey.trim();
    }

    console.error('Failed to get VAPID public key from function:', error || data);
  } catch (err) {
    console.error('VAPID fallback invocation failed:', err);
  }

  return null;
};


export const isPushSupported = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
};

const urlBase64ToUint8Array = (base64String: string): Uint8Array => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
};

const SW_READY_TIMEOUT_MS = 8000;

async function getOrRegisterServiceWorker(): Promise<ServiceWorkerRegistration> {
  let registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    registration = await navigator.serviceWorker.register('/sw.js');
  }

  // `ready` puede no resolverse nunca (navegadores embebidos, SW que no activa).
  // Sin timeout, todo lo que lo espere se queda colgado.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Service worker no estuvo listo a tiempo')),
          SW_READY_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  return registration;
}

export const subscribeToPushNotifications = async (name = 'Usuario'): Promise<boolean> => {
  try {
    const permissionGranted = await requestNotificationPermission();
    if (!permissionGranted) {
      alert('Permiso de notificaciones denegado');
      return false;
    }

    if (!('serviceWorker' in navigator)) {
      alert('Tu navegador no soporta Service Workers');
      return false;
    }

    const registration = await getOrRegisterServiceWorker();

    let subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      const publicKey = await getVapidPublicKey();
      if (!publicKey) {
        alert('No se pudo obtener la clave de notificaciones');
        return false;
      }

      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const subscriptionData = subscription.toJSON();
    if (!subscriptionData.endpoint || !subscriptionData.keys?.p256dh || !subscriptionData.keys?.auth) {
      alert('Datos de suscripción incompletos');
      return false;
    }

    const { error } = await supabase.rpc('upsert_push_subscription', {
      p_endpoint: subscriptionData.endpoint,
      p_p256dh: subscriptionData.keys.p256dh,
      p_auth: subscriptionData.keys.auth,
      p_name: name.trim() || undefined,
    });

    if (error) {
      console.error('Failed to save subscription:', error);
      alert('Error al guardar suscripción');
      return false;
    }

    currentSubscription = {
      endpoint: subscriptionData.endpoint,
      keys: {
        p256dh: subscriptionData.keys.p256dh,
        auth: subscriptionData.keys.auth,
      },
    };

    emitPushStatusChanged(true);
    return true;
  } catch (error) {
    console.error('Error subscribing to push notifications:', error);
    return false;
  }
};

export const unsubscribeFromPushNotifications = async (): Promise<boolean> => {
  try {
    if (!('serviceWorker' in navigator)) return false;

    const registration = await getOrRegisterServiceWorker();
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      const endpoint = subscription.endpoint;

      await subscription.unsubscribe();

      const { error } = await supabase.rpc('set_push_subscription_active', {
        p_endpoint: endpoint,
        p_active: false,
      });

      if (error) {
        console.warn('Could not mark subscription inactive:', error.message);
      }
    }

    currentSubscription = null;
    emitPushStatusChanged(false);
    return true;
  } catch (error) {
    console.error('Error unsubscribing from push notifications:', error);
    return false;
  }
};

export const getCurrentSubscriptionStatus = async (): Promise<boolean> => {
  try {
    if (!('serviceWorker' in navigator)) return false;

    const registration = await getOrRegisterServiceWorker();
    const subscription = await registration.pushManager.getSubscription();

    // Sin suscripción en el navegador => no habilitadas.
    if (!subscription) return false;

    // Si existe en navegador, validamos en BD (is_active).
    const { data, error } = await supabase.rpc('get_push_subscription_active', {
      p_endpoint: subscription.endpoint,
    });

    if (!error && typeof data === 'boolean') return data;

    // Failsafe: si el navegador sí está suscrito, no mostrar "activar" por falsos negativos temporales.
    return true;
  } catch (error) {
    console.error('Error checking subscription status:', error);

    // Failsafe extra: intenta confirmar solo con navegador
    try {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await getOrRegisterServiceWorker();
      const swSub = await reg.pushManager.getSubscription();
      return !!swSub;
    } catch {
      return false;
    }
  }
};

export const triggerTestNotification = async (): Promise<boolean> => {
  try {
    const registration = await getOrRegisterServiceWorker();
    const subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      alert('No hay suscripción activa');
      return false;
    }

    const { error } = await supabase.functions.invoke('send-push-notification', {
      body: {
        testMode: true,
        endpoint: subscription.endpoint,
      },
    });

    if (error) {
      console.error('Failed to send test notification:', error);
      alert('Error al enviar notificación de prueba');
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error triggering test notification:', error);
    return false;
  }
};

export const markCurrentSubscriptionAsReported = async (
  month: string,
  year: number,
  fullName?: string,
): Promise<boolean> => {
  try {
    const userEmail = await getSafeCurrentUserEmail();
    const monthNorm = normalizeMonth(month);

    const cacheLocal = () => {
      if (!userEmail) return;
      try {
        localStorage.setItem(submittedCacheKey(userEmail, monthNorm, year), '1');
      } catch {
        // ignore storage errors
      }
    };

    // Solo se marca la suscripción de ESTE navegador (por endpoint). Antes también se buscaban
    // suscripciones por nombre y se marcaban las de otras personas con el mismo nombre.
    let endpoint: string | null = currentSubscription?.endpoint ?? null;
    let p256dh: string | null = currentSubscription?.keys.p256dh ?? null;
    let auth: string | null = currentSubscription?.keys.auth ?? null;

    try {
      if ('serviceWorker' in navigator) {
        const registration = await getOrRegisterServiceWorker();
        const swSub = await registration.pushManager.getSubscription();
        const swJson = swSub?.toJSON();
        if (swSub?.endpoint) {
          endpoint = swSub.endpoint;
          p256dh = swJson?.keys?.p256dh ?? p256dh;
          auth = swJson?.keys?.auth ?? auth;
        }
      }
    } catch (err) {
      console.warn('Could not read SW subscription while marking report:', err);
    }

    if (!endpoint) {
      // Este navegador no tiene notificaciones activadas: nada que marcar en BD.
      cacheLocal();
      return true;
    }

    // Asegura que la fila exista (p. ej. si el navegador está suscrito pero la BD no lo sabe)
    if (p256dh && auth) {
      const { error: upsertError } = await supabase.rpc('upsert_push_subscription', {
        p_endpoint: endpoint,
        p_p256dh: p256dh,
        p_auth: auth,
        p_name: (fullName || '').trim() || undefined,
      });
      if (upsertError) {
        console.warn('Could not upsert subscription while marking report:', upsertError.message);
      }
    }

    const { error } = await supabase.rpc('mark_push_subscription_reported', {
      p_endpoint: endpoint,
      p_month: monthNorm,
      p_year: year,
      p_name: (fullName || '').trim() || undefined,
    });

    if (error) {
      console.error('Failed to mark subscription as reported:', error);
      return false;
    }

    cacheLocal();
    return true;
  } catch (error) {
    console.error('Error marking subscription as reported:', error);
    return false;
  }
};

export const sendReportReminder = async (): Promise<boolean> => {
  try {
    const { data, error } = await supabase.functions.invoke('send-push-notification');

    if (error) {
      console.error('Failed to send reminder notifications:', error);
      return false;
    }

    console.log('Reminder notifications sent:', data);
    return true;
  } catch (error) {
    console.error('Error sending reminder notifications:', error);
    return false;
  }
};


// --- Backward-compat exports for existing UI imports ---
export const PUSH_SUBSCRIPTION_STATUS_EVENT = PUSH_STATUS_EVENT;
export const isPushNotificationSupported = isPushSupported;

export const getPushSubscriptionStatus = async () => {
  return getCurrentSubscriptionStatus();
};
