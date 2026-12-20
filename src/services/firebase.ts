import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { isSupported as isMessagingSupported } from 'firebase/messaging';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import firebaseConfig from '../../firebase-applet-config.json';
import type { IntegrationCapabilityStatus } from '../types/models';

const app = initializeApp(firebaseConfig);

// CRITICAL: Pass firestoreDatabaseId explicitly for Enterprise Firestore edition
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const BOOTSTRAPPED_ADMIN_EMAIL = 'beherasagun@gmail.com';

// Startup Firestore connection check
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

let appCheckInitialized = false;

export function initializeAppCheckIfConfigured(): {
  configured: boolean;
  reason: string;
} {
  const siteKey =
    (import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY as string | undefined) ||
    firebaseConfig.recaptchaSiteKey;

  if (!siteKey) {
    return {
      configured: false,
      reason: 'App Check reCAPTCHA site key (VITE_FIREBASE_APPCHECK_SITE_KEY) not configured yet.',
    };
  }

  if (!appCheckInitialized) {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckInitialized = true;
  }

  return {
    configured: true,
    reason: 'Firebase App Check active with reCAPTCHA v3.',
  };
}

export async function checkFcmReadiness(): Promise<{
  browserSupported: boolean;
  vapidConfigured: boolean;
  permission: NotificationPermission | 'unsupported';
}> {
  const browserSupported = await isMessagingSupported().catch(() => false);
  const vapidConfigured = Boolean(import.meta.env.VITE_FIREBASE_VAPID_KEY);
  const permission =
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';

  return {
    browserSupported,
    vapidConfigured,
    permission,
  };
}

export async function getIntegrationReadiness(): Promise<IntegrationCapabilityStatus[]> {
  const appCheck = initializeAppCheckIfConfigured();
  const fcm = await checkFcmReadiness();
  const mapsConfigured = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const functionsEndpoint = Boolean(import.meta.env.VITE_FIREBASE_FUNCTIONS_URL);

  return [
    {
      name: 'Firebase Authentication',
      status: 'active',
      detail: `Google Sign-In enabled on project ${firebaseConfig.projectId}.`,
    },
    {
      name: 'Cloud Firestore & Security Rules',
      status: 'active',
      detail: `Database ${firebaseConfig.firestoreDatabaseId} connected with RBAC rules deployed.`,
    },
    {
      name: 'Google Maps & Nearby Hospitals',
      status: mapsConfigured ? 'active' : 'prepared_config_required',
      detail: mapsConfigured
        ? 'Maps JS API & Places API (New) active via VITE_GOOGLE_MAPS_API_KEY.'
        : 'Requires VITE_GOOGLE_MAPS_API_KEY to fetch live hospital locations.',
    },
    {
      name: 'Firebase Cloud Messaging (FCM)',
      status: fcm.vapidConfigured ? 'active' : 'prepared_config_required',
      detail: fcm.vapidConfigured
        ? `Web push configured (Permission: ${fcm.permission}).`
        : 'In-app Firestore notifications are live; external Web Push requires VITE_FIREBASE_VAPID_KEY and public/firebase-messaging-sw.js.',
    },
    {
      name: 'Firebase Cloud Functions (SMS / Webhook)',
      status: functionsEndpoint ? 'active' : 'prepared_config_required',
      detail: functionsEndpoint
        ? 'Cloud Functions dispatch endpoint configured.'
        : 'Requires deploying Firebase Cloud Functions (onIncidentCreated SMS/Push + ESP32 HTTPS webhook) with VITE_FIREBASE_FUNCTIONS_URL.',
    },
    {
      name: 'Firebase App Check',
      status: appCheck.configured ? 'active' : 'prepared_config_required',
      detail: appCheck.reason,
    },
    {
      name: 'ESP32 Hardware Telemetry Layer',
      status: 'prepared_config_required',
      detail: 'Web Serial JSON parser & Cloud Function payload schema ready; connect a physical ESP32 IMU + GPS unit to stream real sensor packets.',
    },
  ];
}

export { firebaseConfig };
