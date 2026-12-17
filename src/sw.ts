import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

interface SwWindowClient {
  url: string;
  focus: () => Promise<SwWindowClient>;
  postMessage: (message: unknown) => void;
}

interface SwExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationEvent extends SwExtendableEvent {
  action: string;
  notification: Notification & { data?: { doseId?: string; url?: string } };
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
  skipWaiting: () => Promise<void>;
  clients: {
    claim: () => Promise<void>;
    matchAll: (options?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

const swSelf = self as unknown as SwGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST || []);

swSelf.addEventListener('install', () => {
  void swSelf.skipWaiting();
});

swSelf.addEventListener('activate', (event: SwExtendableEvent) => {
  event.waitUntil(swSelf.clients.claim());
});

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

swSelf.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  const action = event.action || '';
  const doseId = event.notification.data?.doseId || '';
  event.notification.close();

  event.waitUntil(
    (async () => {
      const clientsList = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (clientsList.length > 0) {
        const target = clientsList[0];
        if ((action === 'taken' || action === 'snooze') && doseId) {
          target.postMessage({
            type: 'DOSE_NOTIFICATION_ACTION',
            action,
            doseId,
          });
        }
        try {
          await target.focus();
        } catch {
          // Ignore focus restrictions on mobile browsers
        }
        return;
      }

      const targetUrl =
        (action === 'taken' || action === 'snooze') && doseId
          ? `/?notifAction=${encodeURIComponent(action)}&doseId=${encodeURIComponent(doseId)}`
          : '/';
      await swSelf.clients.openWindow(targetUrl);
    })()
  );
});
