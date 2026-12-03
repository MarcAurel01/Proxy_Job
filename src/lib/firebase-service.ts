import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  sendEmailVerification,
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
import {
  validateContact,
  validatePhone,
  validateImageUrl,
  isSyntheticPhoneEmail,
} from "./validation";
import { checkRateLimit, resetRateLimit } from "./rate-limit";

const AUTH_WINDOW_MS = 15 * 60 * 1000;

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
  contact?: string;
  email?: string;
  phone?: string;
  password: string;
  role: "client" | "artisan" | "both";
  activity?: string;
  entityType?: "particulier" | "entreprise";
  companyName?: string;
}): Promise<AuthResult> {
  const {
    name,
    contact,
    email = "",
    phone = "",
    password,
    role,
    activity = "Bricolage",
    entityType = "particulier",
    companyName = "",
  } = params;

  const contactCheck = validateContact(contact ?? (email || phone));
  if (!contactCheck.ok) throw new Error(contactCheck.error);

  const authEmail = contactCheck.kind === "email" ? contactCheck.value : contactCheck.authEmail;

  const regLimit = checkRateLimit(`fb:register`, 5, 60 * 60 * 1000);
  if (!regLimit.allowed) {
    throw new Error("Trop de tentatives d'inscription. Patientez quelques minutes avant de réessayer.");
  }

  let fbUser: FirebaseUser;
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, authEmail, password);
    fbUser = userCredential.user;
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    if (code === "auth/email-already-in-use") {
      throw new Error(
        contactCheck.kind === "phone"
          ? "Un compte existe déjà avec ce numéro de téléphone."
          : "Un compte existe déjà avec cette adresse email."
      );
    }
    if (code === "auth/too-many-requests") {
      throw new Error("Trop de tentatives. Patientez quelques minutes avant de réessayer.");
    }
    throw e;
  }

  const token = await fbUser.getIdToken();

  // Envoi réel de l'email de vérification uniquement pour les comptes email
  if (contactCheck.kind === "email") {
    try {
      await sendEmailVerification(fbUser);
    } catch {
      // Ne bloque pas la création du compte si le quota d'envoi email est atteint
    }
  }

  const spaces: Space[] = [];
  if (role === "client" || role === "both") spaces.push("client");
  if (role === "artisan" || role === "both") spaces.push("artisan");

  const now = new Date().toISOString();
  const userDoc: UserDoc = {
    id: fbUser.uid,
    email: contactCheck.kind === "email" ? contactCheck.value : "",
    name: name.trim(),
    phone: contactCheck.kind === "phone" ? contactCheck.value : phone.trim(),
    bio: "",
    avatar: "",
    city: "Paris",
    lat: DEFAULT_LOCATION.lat,
    lng: DEFAULT_LOCATION.lng,
    emailVerified: contactCheck.kind === "email" ? fbUser.emailVerified : false,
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
      entityType,
      companyName: companyName.trim(),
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
export async function loginFirebase(contact: string, password: string): Promise<AuthResult> {
  const contactCheck = validateContact(contact);
  if (!contactCheck.ok) throw new Error(contactCheck.error);

  const authEmail = contactCheck.kind === "email" ? contactCheck.value : contactCheck.authEmail;
  const loginKey = `fb:login:${authEmail}`;
  const loginLimit = checkRateLimit(loginKey, 5, AUTH_WINDOW_MS);
  if (!loginLimit.allowed) {
    throw new Error(
      "Trop de tentatives de connexion. Patientez quelques minutes avant de réessayer."
    );
  }

  let fbUser: FirebaseUser;
  try {
    const userCredential = await signInWithEmailAndPassword(auth, authEmail, password);
    fbUser = userCredential.user;
    resetRateLimit(loginKey);
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    if (code === "auth/too-many-requests") {
      throw new Error("Trop de tentatives. Compte temporairement bloqué, réessayez plus tard.");
    }
    if (
      code === "auth/invalid-credential" ||
      code === "auth/user-not-found" ||
      code === "auth/wrong-password"
    ) {
      throw new Error("Identifiants incorrects. Vérifiez votre email ou téléphone et votre mot de passe.");
    }
    throw e;
  }

  const token = await fbUser.getIdToken();

  const userSnap = await getDoc(doc(firestore, "users", fbUser.uid));
  let userDoc: UserDoc;

  if (userSnap.exists()) {
    userDoc = userSnap.data() as UserDoc;
  } else {
    const cleanEmail = isSyntheticPhoneEmail(fbUser.email) ? "" : fbUser.email || "";
    const fallbackName =
      fbUser.displayName || (cleanEmail ? cleanEmail.split("@")[0] : contactCheck.value);
    // Si l'utilisateur existait dans Auth mais pas dans Firestore, on initialise
    userDoc = {
      id: fbUser.uid,
      email: cleanEmail,
      name: fallbackName,
      phone: contactCheck.kind === "phone" ? contactCheck.value : fbUser.phoneNumber || "",
      bio: "",
      avatar: fbUser.photoURL || "",
      city: "Paris",
      lat: DEFAULT_LOCATION.lat,
      lng: DEFAULT_LOCATION.lng,
      emailVerified: cleanEmail ? fbUser.emailVerified : false,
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

// ── Connexion & Inscription via Google (Google Sign-In) ─────────
export async function loginWithGoogleFirebase(): Promise<AuthResult> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const userCredential = await signInWithPopup(auth, provider);
  const fbUser = userCredential.user;
  const token = await fbUser.getIdToken();

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);

  let userDoc: UserDoc;
  let isNewUser = false;
  let needsProfileCompletion = false;

  const avatarCheck = validateImageUrl(fbUser.photoURL ?? "");
  const safeAvatar = avatarCheck.ok ? avatarCheck.value : "";

  if (userSnap.exists()) {
    userDoc = userSnap.data() as UserDoc;
    // Si l'utilisateur n'a pas de numéro de téléphone ou n'a pas configuré ses espaces
    if (!userDoc.phone || !userDoc.spaces || userDoc.spaces.length === 0) {
      needsProfileCompletion = true;
    }
  } else {
    // Premier login Google : nouvel utilisateur
    isNewUser = true;
    needsProfileCompletion = true;
    const now = new Date().toISOString();
    userDoc = {
      id: fbUser.uid,
      email: fbUser.email || "",
      name: fbUser.displayName || fbUser.email?.split("@")[0] || "Utilisateur",
      phone: fbUser.phoneNumber || "",
      bio: "",
      avatar: safeAvatar,
      city: "Paris",
      lat: DEFAULT_LOCATION.lat,
      lng: DEFAULT_LOCATION.lng,
      emailVerified: fbUser.emailVerified,
      phoneVerified: !!fbUser.phoneNumber,
      spaces: [],
      createdAt: now,
    };
    await setDoc(userRef, userDoc);
  }

  // Présence en temps réel
  try {
    await set(ref(rtdb, `presence/${fbUser.uid}`), {
      online: true,
      lastSeen: Date.now(),
    });
  } catch {}

  return {
    user: userDoc,
    token,
    spaces: userDoc.spaces || [],
    isNewUser,
    needsProfileCompletion,
  };
}

// ── Compléter le profil utilisateur (ex: post Google Sign-In) ──
export async function completeGoogleProfileFirebase(params: {
  role: "client" | "artisan" | "both";
  phone: string;
  name?: string;
  activity?: string;
  entityType?: "particulier" | "entreprise";
  companyName?: string;
}): Promise<AuthResult> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error("Aucun utilisateur connecté.");

  const phoneCheck = validatePhone(params.phone);
  if (!phoneCheck.ok) throw new Error(phoneCheck.error);

  const token = await fbUser.getIdToken();
  const spaces: Space[] = [];
  if (params.role === "client" || params.role === "both") spaces.push("client");
  if (params.role === "artisan" || params.role === "both") spaces.push("artisan");

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);
  const existing = userSnap.exists() ? (userSnap.data() as UserDoc) : null;

  const now = new Date().toISOString();
  const updatedUser: UserDoc = {
    id: fbUser.uid,
    email: existing?.email || fbUser.email || "",
    name: params.name?.trim() || existing?.name || fbUser.displayName || "Utilisateur",
    phone: phoneCheck.value,
    bio: existing?.bio || "",
    avatar: existing?.avatar || fbUser.photoURL || "",
    city: existing?.city || "Paris",
    lat: existing?.lat ?? DEFAULT_LOCATION.lat,
    lng: existing?.lng ?? DEFAULT_LOCATION.lng,
    emailVerified: fbUser.emailVerified,
    // Jamais marquer un numéro comme vérifié sans preuve Firebase Auth réelle
    phoneVerified: !!fbUser.phoneNumber,
    spaces,
    createdAt: existing?.createdAt || now,
  };

  await setDoc(userRef, updatedUser, { merge: true });

  // Si artisan demandé, créer ou mettre à jour le profil artisan
  if (spaces.includes("artisan")) {
    const artisanRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artisanDoc: ArtisanProfileDoc = {
      id: fbUser.uid,
      userId: fbUser.uid,
      activity: params.activity || "Bricolage",
      entityType: params.entityType || "particulier",
      companyName: params.companyName?.trim() || "",
      description: "",
      skills: [],
      availability: { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
      views: 0,
      completedJobs: 0,
      createdAt: now,
    };
    await setDoc(artisanRef, artisanDoc, { merge: true });
  }

  return {
    user: updatedUser,
    token,
    spaces,
    isNewUser: false,
    needsProfileCompletion: false,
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
