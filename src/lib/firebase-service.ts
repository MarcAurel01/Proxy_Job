import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import { ref, set, push, onValue, get, child } from "firebase/database";
import { auth, firestore, rtdb } from "./firebase";
import type {
  AuthResult,
  MeResponse,
  MeUser,
  MeArtisan,
  Space,
  ArtisanListItem,
  OfferItem,
  ProposalItem,
  Conversation,
  ReviewItem,
} from "./types";
import { DEFAULT_LOCATION } from "./constants";
import { haversineKm } from "./distance";

export interface UserDoc {
  id: string;
  email: string;
  name: string;
  phone: string;
  bio: string;
  avatar: string;
  city: string;
  lat: number | null;
  lng: number | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  spaces: Space[];
  createdAt: string;
}

export interface ArtisanProfileDoc {
  id: string;
  userId: string;
  activity: string;
  entityType: "particulier" | "entreprise";
  companyName: string;
  description: string;
  skills: string[];
  availability: { days: string[]; hours: string };
  views: number;
  completedJobs: number;
  createdAt: string;
}

// ── Inscription Client Firebase ─────────────────────────────
export async function registerFirebase(params: {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role: "client" | "artisan" | "both";
  activity?: string;
}): Promise<AuthResult> {
  const { name, email, phone = "", password, role, activity = "Bricolage" } = params;
  const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const fbUser = userCredential.user;
  const token = await fbUser.getIdToken();

  const spaces: Space[] = [];
  if (role === "client" || role === "both") spaces.push("client");
  if (role === "artisan" || role === "both") spaces.push("artisan");

  const now = new Date().toISOString();
  const userDoc: UserDoc = {
    id: fbUser.uid,
    email: fbUser.email || email.trim(),
    name: name.trim(),
    phone: phone.trim(),
    bio: "",
    avatar: "",
    city: "Paris",
    lat: DEFAULT_LOCATION.lat,
    lng: DEFAULT_LOCATION.lng,
    emailVerified: fbUser.emailVerified,
    phoneVerified: false,
    spaces,
    createdAt: now,
  };

  // Enregistrement de l'utilisateur dans Firestore
  await setDoc(doc(firestore, "users", fbUser.uid), userDoc);

  // Si espace artisan demandé, créer le profil artisan dans Firestore
  if (spaces.includes("artisan")) {
    const artisanDoc: ArtisanProfileDoc = {
      id: fbUser.uid,
      userId: fbUser.uid,
      activity: activity || "Bricolage",
      entityType: "particulier",
      companyName: "",
      description: "",
      skills: [],
      availability: { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
      views: 0,
      completedJobs: 0,
      createdAt: now,
    };
    await setDoc(doc(firestore, "artisanProfiles", fbUser.uid), artisanDoc);
  }

  // Présence par défaut dans la Realtime Database
  await set(ref(rtdb, `presence/${fbUser.uid}`), {
    online: true,
    lastSeen: Date.now(),
  });

  return {
    user: userDoc,
    token,
    spaces,
  };
}

// ── Connexion Client Firebase ───────────────────────────────
export async function loginFirebase(email: string, password: string): Promise<AuthResult> {
  const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const fbUser = userCredential.user;
  const token = await fbUser.getIdToken();

  const userSnap = await getDoc(doc(firestore, "users", fbUser.uid));
  let userDoc: UserDoc;

  if (userSnap.exists()) {
    userDoc = userSnap.data() as UserDoc;
  } else {
    // Si l'utilisateur existait dans Auth mais pas dans Firestore, on initialise
    userDoc = {
      id: fbUser.uid,
      email: fbUser.email || email.trim(),
      name: fbUser.displayName || email.split("@")[0],
      phone: fbUser.phoneNumber || "",
      bio: "",
      avatar: fbUser.photoURL || "",
      city: "Paris",
      lat: DEFAULT_LOCATION.lat,
      lng: DEFAULT_LOCATION.lng,
      emailVerified: fbUser.emailVerified,
      phoneVerified: !!fbUser.phoneNumber,
      spaces: ["client"],
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(firestore, "users", fbUser.uid), userDoc);
  }

  // Marquer l'utilisateur en ligne dans la Realtime Database
  await set(ref(rtdb, `presence/${fbUser.uid}`), {
    online: true,
    lastSeen: Date.now(),
  });

  return {
    user: userDoc,
    token,
    spaces: userDoc.spaces || ["client"],
  };
}

// ── Connexion via Google (Google Sign-In) ─────────────────────
export async function loginWithGoogleFirebase(): Promise<AuthResult> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  
  const userCredential = await signInWithPopup(auth, provider);
  const fbUser = userCredential.user;
  const token = await fbUser.getIdToken();

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);
  let userDoc: UserDoc;

  if (userSnap.exists()) {
    userDoc = userSnap.data() as UserDoc;
  } else {
    // Premier login Google : initialisation du document utilisateur
    userDoc = {
      id: fbUser.uid,
      email: fbUser.email || "",
      name: fbUser.displayName || fbUser.email?.split("@")[0] || "Utilisateur",
      phone: fbUser.phoneNumber || "",
      bio: "",
      avatar: fbUser.photoURL || "",
      city: "Paris",
      lat: DEFAULT_LOCATION.lat,
      lng: DEFAULT_LOCATION.lng,
      emailVerified: fbUser.emailVerified,
      phoneVerified: !!fbUser.phoneNumber,
      spaces: ["client"],
      createdAt: new Date().toISOString(),
    };
    await setDoc(userRef, userDoc);
  }

  // Présence en temps réel
  await set(ref(rtdb, `presence/${fbUser.uid}`), {
    online: true,
    lastSeen: Date.now(),
  });

  return {
    user: userDoc,
    token,
    spaces: userDoc.spaces || ["client"],
  };
}

// ── Déconnexion ─────────────────────────────────────────────
export async function logoutFirebase(): Promise<void> {
  if (auth.currentUser) {
    try {
      await set(ref(rtdb, `presence/${auth.currentUser.uid}`), {
        online: false,
        lastSeen: Date.now(),
      });
    } catch {}
  }
  await signOut(auth);
}

// ── Récupération de la session courante (Me) ────────────────
export async function getCurrentUserFirebase(): Promise<MeResponse | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;

  const userSnap = await getDoc(doc(firestore, "users", currentUser.uid));
  if (!userSnap.exists()) return null;

  const user = userSnap.data() as UserDoc;
  let artisanProfile: MeArtisan | null = null;

  if (user.spaces?.includes("artisan")) {
    const artSnap = await getDoc(doc(firestore, "artisanProfiles", currentUser.uid));
    if (artSnap.exists()) {
      artisanProfile = artSnap.data() as MeArtisan;
    }
  }

  return {
    user,
    spaces: user.spaces || ["client"],
    artisanProfile,
    counts: {
      notifications: 0,
      messages: 0,
      favorites: 0,
    },
  };
}
