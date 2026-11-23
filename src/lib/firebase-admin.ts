import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getDatabase, type Database } from "firebase-admin/database";

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "proxyjob-2137d";
const databaseURL =
  process.env.FIREBASE_DATABASE_URL ||
  "https://proxyjob-2137d-default-rtdb.europe-west1.firebasedatabase.app";

let app: App;

if (!getApps().length) {
  // If FIREBASE_SERVICE_ACCOUNT_KEY is defined in env, parse and use cert
  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    try {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
      app = initializeApp({
        credential: cert(serviceAccount),
        projectId,
        databaseURL,
      });
    } catch (e) {
      console.warn("Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY, defaulting to project config", e);
      app = initializeApp({
        projectId,
        databaseURL,
      });
    }
  } else {
    app = initializeApp({
      projectId,
      databaseURL,
    });
  }
} else {
  app = getApps()[0]!;
}

export const adminDb: Firestore = getFirestore(app);
export const adminRtdb: Database = getDatabase(app);
export { app as adminApp };
