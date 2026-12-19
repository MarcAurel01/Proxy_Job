import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  initializeAppCheck,
  getToken as getAppCheckToken,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheck,
} from "firebase/app-check";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getDatabase, type Database } from "firebase/database";
import { getAuth, type Auth } from "firebase/auth";

// Les valeurs sont chargées depuis .env.local (jamais committées en clair dans Git).
// IMPORTANT : Ces variables NEXT_PUBLIC_ sont intégrées au bundle JS au build.
// La vraie barrière de sécurité est assurée par les règles Firestore/RTDB
// et les restrictions HTTP / domaines autorisés dans Google Cloud & Firebase Console.
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  throw new Error("Configuration Firebase manquante : vérifiez vos variables d'environnement NEXT_PUBLIC_FIREBASE_*.");
}

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firestore: Firestore = getFirestore(app);
export const rtdb: Database = getDatabase(app);
export const auth: Auth = getAuth(app);

let appCheckInstance: AppCheck | null = null;

/**
 * Initialise Firebase App Check côté navigateur si une clé de site reCAPTCHA
 * (`NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY`) est configurée.
 * Activation progressive : n'interrompt pas l'application tant que la clé n'est pas provisionnée.
 */
export function initFirebaseAppCheck(): AppCheck | null {
  if (typeof window === "undefined") return null;
  if (appCheckInstance) return appCheckInstance;

  const siteKey = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY?.trim();
  if (!siteKey) return null;

  if (
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN
  ) {
    (
      window as Window & { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN =
      process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN === "true"
        ? true
        : process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN;
  }

  const providerMode = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_PROVIDER?.trim().toLowerCase();
  const provider =
    providerMode === "enterprise"
      ? new ReCaptchaEnterpriseProvider(siteKey)
      : new ReCaptchaV3Provider(siteKey);

  appCheckInstance = initializeAppCheck(app, {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  return appCheckInstance;
}

/**
 * Récupère un jeton App Check valide pour accompagner les appels backend sensibles,
 * ou `null` si App Check n'est pas encore activé dans l'environnement client.
 */
export async function getFirebaseAppCheckToken(forceRefresh = false): Promise<string | null> {
  const instance = initFirebaseAppCheck();
  if (!instance) return null;
  try {
    const result = await getAppCheckToken(instance, forceRefresh);
    return result.token || null;
  } catch {
    return null;
  }
}

initFirebaseAppCheck();

export default app;
