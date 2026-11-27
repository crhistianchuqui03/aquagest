import type { PushConfig } from '@aquagest/shared';
import { apiFetch } from './api';

export type PushState = 'unsupported' | 'denied' | 'subscribed' | 'unsubscribed';

export const pushSupported = (): boolean =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/** Espera al service worker; si no hay (p. ej. en desarrollo) falla en vez de colgarse. */
async function readyRegistration(timeoutMs = 5000): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Service worker no disponible')), timeoutMs),
    ),
  ]);
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const registration = await readyRegistration(2000);
    const subscription = await registration.pushManager.getSubscription();
    return subscription ? 'subscribed' : 'unsubscribed';
  } catch {
    return 'unsupported';
  }
}

/** Convierte la clave VAPID (base64url) al formato que pide PushManager. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export async function enablePush(): Promise<PushState> {
  const config = await apiFetch<PushConfig>('/notifications/push/config');
  if (!config.enabled || !config.publicKey) return 'unsupported';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'unsubscribed';

  const registration = await readyRegistration();
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    }));
  const json = subscription.toJSON();
  await apiFetch<void>('/notifications/push/subscriptions', {
    method: 'POST',
    body: { endpoint: json.endpoint, keys: json.keys },
  });
  return 'subscribed';
}

export async function disablePush(): Promise<PushState> {
  // getRegistration responde al instante (sin esperar a un SW que quizá no exista).
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await apiFetch<void>('/notifications/push/subscriptions', {
      method: 'DELETE',
      body: { endpoint: subscription.endpoint },
    }).catch(() => undefined);
    await subscription.unsubscribe();
  }
  return 'unsubscribed';
}
