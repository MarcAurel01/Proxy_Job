import { existsSync, readFileSync } from "node:fs";
import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getAppCheck, type AppCheck } from "firebase-admin/app-check";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getDatabase, type Database } from "firebase-admin/database";

if (typeof window !== "undefined") {
  throw new Error("firebase-admin ne doit jamais être exécuté dans le navigateur.");
}

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "proxyjob-2137d";
const databaseURL =
  process.env.FIREBASE_DATABASE_URL ||
  "https://proxyjob-2137d-default-rtdb.europe-west1.firebasedatabase.app";

const isProdRuntime =
  process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST?.trim());

function initAdminApp(): App {
  if (getApps().length > 0) return getApps()[0]!;

  const rawSaKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (rawSaKey) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawSaKey) as Record<string, unknown>;
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_KEY invalide : JSON malformé côté serveur."
      );
    }
    if (!parsed || typeof parsed.private_key !== "string" || typeof parsed.client_email !== "string") {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_KEY incomplet (client_email / private_key manquants)."
      );
    }
    return initializeApp({
      credential: cert(parsed),
      projectId,
      databaseURL,
    });
  }

  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (gacPath) {
    if (!existsSync(gacPath)) {
      throw new Error(`Fichier GOOGLE_APPLICATION_CREDENTIALS introuvable : ${gacPath}`);
    }
    const parsed = JSON.parse(readFileSync(gacPath, "utf8")) as Record<string, unknown>;
    return initializeApp({
      credential: cert(parsed),
      projectId,
      databaseURL,
    });
  }

  if (isProdRuntime && !isEmulator) {
    throw new Error(
      "Identifiants Firebase Admin SDK manquants en production (FIREBASE_SERVICE_ACCOUNT_KEY ou GOOGLE_APPLICATION_CREDENTIALS requis)."
    );
  }

  return initializeApp({
    projectId,
    databaseURL,
  });
}

let cachedApp: App | null = null;

function getAdminApp(): App {
  if (!cachedApp) {
    cachedApp = initAdminApp();
  }
  return cachedApp;
}

/**
 * Crée un proxy paresseux pour retarder l'initialisation Admin SDK jusqu'au premier
 * appel effectif côté serveur (évite l'échec du build Next.js ou des boucles RTDB en test).
 */
function createLazyService<T extends object>(loader: () => T): T {
  let cached: T | null = null;
  const resolve = (): T => {
    if (!cached) {
      cached = loader();
    }
    return cached;
  };
  return new Proxy({} as T, {
    get(_target, prop) {
      const instance = resolve();
      const val = Reflect.get(instance, prop, instance);
      return typeof val === "function" ? val.bind(instance) : val;
    },
  });
}

export const adminAuth: Auth = createLazyService(() => getAuth(getAdminApp()));
export const adminAppCheck: AppCheck = createLazyService(() => getAppCheck(getAdminApp()));
export const adminDb: Firestore = createLazyService(() => getFirestore(getAdminApp()));
export const adminRtdb: Database = createLazyService(() => getDatabase(getAdminApp()));
export const adminApp: App = createLazyService(() => getAdminApp());
