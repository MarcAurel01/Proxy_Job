import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getDatabase, type Database } from "firebase/database";
import { getAuth, type Auth } from "firebase/auth";

const firebaseConfig = {
  projectId: "proxyjob-2137d",
  appId: "1:237572710734:web:f17b3642b5b48d5b71fe1f",
  databaseURL: "https://proxyjob-2137d-default-rtdb.europe-west1.firebasedatabase.app",
  storageBucket: "proxyjob-2137d.firebasestorage.app",
  apiKey: "AIzaSyBKVef66OCqF15S8WaN0FF4N7V2fVJEWew",
  authDomain: "proxyjob-2137d.firebaseapp.com",
  messagingSenderId: "237572710734",
  measurementId: "G-XPXKDD86M4",
};

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firestore: Firestore = getFirestore(app);
export const rtdb: Database = getDatabase(app);
export const auth: Auth = getAuth(app);
export default app;
