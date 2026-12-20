import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { getApps } from 'firebase/app';
import { checkFcmReadiness } from './firebase';

export interface FcmRegistrationResult {
  status: 'unconfigured' | 'permission_pending' | 'ready';
  message: string;
  tokenPreview?: string;
}

/**
 * Registers the Firebase Cloud Messaging service worker and requests browser push permission.
 * Clearly distinguishes browser Web Push from native Android background services.
 */
export async function requestBrowserFcmSetup(): Promise<FcmRegistrationResult> {
  const readiness = await checkFcmReadiness();

  if (!readiness.browserSupported) {
    return {
      status: 'unconfigured',
      message: 'Push alerts are not available in this browser. In-app alerts stay active.',
    };
  }

  if (typeof Notification === 'undefined') {
    return {
      status: 'unconfigured',
      message: 'Notification API unavailable on this device.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      status: 'permission_pending',
      message:
        'Notification permission was not granted. Enable notifications in browser settings to receive push alerts.',
    };
  }

  // Register FCM service worker
  let swReg: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    try {
      swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/firebase-cloud-messaging-push-scope',
      });
    } catch {
      // Service worker registration optional if blocked in sandboxed iframe
    }
  }

  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  if (!vapidKey) {
    return {
      status: 'permission_pending',
      message: 'Alerts enabled in browser. External push setup is not finished yet.',
    };
  }

  try {
    const supported = await isSupported();
    if (!supported || getApps().length === 0) {
      return {
        status: 'unconfigured',
        message: 'Firebase Messaging SDK unavailable.',
      };
    }

    const messaging = getMessaging(getApps()[0]);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swReg,
    });

    if (!token) {
      return {
        status: 'permission_pending',
        message: 'Permission granted, waiting for FCM registration token.',
      };
    }

    return {
      status: 'ready',
      message: 'Web Push token registered for this browser session.',
      tokenPreview: `${token.slice(0, 12)}…`,
    };
  } catch (err) {
    return {
      status: 'permission_pending',
      message:
        err instanceof Error
          ? `FCM token pending: ${err.message}`
          : 'Unable to acquire FCM token.',
    };
  }
}
