import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  signInWithPopup,
  updateEmail,
  verifyBeforeUpdateEmail,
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
} from "firebase/firestore";
import { onDisconnect, onValue, ref, set } from "firebase/database";
import { auth, firestore, rtdb } from "./firebase";
import type {
  AuthResult,
  MeResponse,
  MeArtisan,
  Space,
} from "./types";
import {
  detectLocationJumpKm,
  geocodeCity,
  isValidGeoPoint,
  lookupCityCoords,
  reverseGeocodeCoords,
  roundPublicCoord,
  validateGpsReading,
} from "./geo";
import {
  validateContact,
  validateEmail,
  validatePhone,
  validateImageUrl,
  sanitizeText,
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
  geoUpdatedAt?: string | null;
  geoSource?: "gps" | "city" | "unset";
  emailVerified: boolean;
  phoneVerified: boolean;
  spaces: Space[];
  createdAt: string;
}

export interface ArtisanProfileDoc {
  id: string;
  userId: string;
  name?: string;
  avatar?: string;
  city?: string;
  lat?: number | null;
  lng?: number | null;
  emailVerified?: boolean;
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

/**
 * Attend que Firebase Auth ait restauré la session persistée après rechargement.
 */
export async function waitForAuthUser(): Promise<FirebaseUser | null> {
  await auth.authStateReady();
  return auth.currentUser;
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

  const cleanName = sanitizeText(name, 120) || "Utilisateur";
  const now = new Date().toISOString();
  const userDoc: UserDoc = {
    id: fbUser.uid,
    email: contactCheck.kind === "email" ? contactCheck.value : "",
    name: cleanName,
    phone: contactCheck.kind === "phone" ? contactCheck.value : phone.trim(),
    bio: "",
    avatar: "",
    city: "",
    lat: null,
    lng: null,
    geoSource: "unset",
    geoUpdatedAt: null,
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
      name: userDoc.name,
      avatar: userDoc.avatar,
      city: userDoc.city,
      lat: typeof userDoc.lat === "number" ? roundPublicCoord(userDoc.lat) : null,
      lng: typeof userDoc.lng === "number" ? roundPublicCoord(userDoc.lng) : null,
      emailVerified: userDoc.emailVerified,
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

  // Présence temps réel bornée à 700ms pour ne jamais bloquer l'inscription
  await raceTimeout(
    set(ref(rtdb, `presence/${fbUser.uid}`), {
      online: true,
      lastSeen: Date.now(),
    }),
    700
  );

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
      city: "",
      lat: null,
      lng: null,
      geoSource: "unset",
      geoUpdatedAt: null,
      emailVerified: cleanEmail ? fbUser.emailVerified : false,
      phoneVerified: !!fbUser.phoneNumber,
      spaces: ["client"],
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(firestore, "users", fbUser.uid), userDoc);
  }

  // Marquer l'utilisateur en ligne dans la Realtime Database (non bloquant)
  await raceTimeout(
    set(ref(rtdb, `presence/${fbUser.uid}`), {
      online: true,
      lastSeen: Date.now(),
    }),
    700
  );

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
    // Complétion requise uniquement si les espaces d'utilisation n'ont pas encore été choisis
    if (!userDoc.spaces || userDoc.spaces.length === 0) {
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
      city: "",
      lat: null,
      lng: null,
      geoSource: "unset",
      geoUpdatedAt: null,
      emailVerified: fbUser.emailVerified,
      phoneVerified: !!fbUser.phoneNumber,
      spaces: [],
      createdAt: now,
    };
    await setDoc(userRef, userDoc);
  }

  // Présence en temps réel (non bloquant)
  await raceTimeout(
    set(ref(rtdb, `presence/${fbUser.uid}`), {
      online: true,
      lastSeen: Date.now(),
    }),
    700
  );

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
  phone?: string;
  name?: string;
  activity?: string;
  entityType?: "particulier" | "entreprise";
  companyName?: string;
}): Promise<AuthResult> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Aucun utilisateur connecté.");

  const rawPhone = (params.phone ?? "").trim();
  let normalizedPhone = "";
  if (rawPhone) {
    const phoneCheck = validatePhone(rawPhone);
    if (!phoneCheck.ok) throw new Error(phoneCheck.error);
    normalizedPhone = phoneCheck.value;
  }

  const token = await fbUser.getIdToken();
  const spaces: Space[] = [];
  if (params.role === "client" || params.role === "both") spaces.push("client");
  if (params.role === "artisan" || params.role === "both") spaces.push("artisan");

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);
  const existing = userSnap.exists() ? (userSnap.data() as UserDoc) : null;

  const now = new Date().toISOString();
  const avatarCheck = validateImageUrl(existing?.avatar || fbUser.photoURL || "");
  const safeAvatar = avatarCheck.ok ? avatarCheck.value : existing?.avatar || "";
  const updatedUser: UserDoc = {
    id: fbUser.uid,
    email: existing?.email || fbUser.email || "",
    name: sanitizeText(params.name, 120) || existing?.name || fbUser.displayName || "Utilisateur",
    phone: normalizedPhone || existing?.phone || fbUser.phoneNumber || "",
    bio: existing?.bio || "",
    avatar: safeAvatar,
    city: existing?.city || "",
    lat: existing?.lat ?? null,
    lng: existing?.lng ?? null,
    geoSource: existing?.geoSource ?? "unset",
    geoUpdatedAt: existing?.geoUpdatedAt ?? null,
    emailVerified: fbUser.emailVerified,
    // Jamais marquer un numéro comme vérifié sans preuve Firebase Auth réelle
    phoneVerified: !!fbUser.phoneNumber,
    spaces,
    createdAt: existing?.createdAt || now,
  };

  await setDoc(userRef, updatedUser, { merge: true });

  // Si artisan demandé, créer ou mettre à jour en préservant les données existantes
  if (spaces.includes("artisan")) {
    const artisanRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artisanRef);
    const prevArt = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
    const artisanDoc: ArtisanProfileDoc = {
      id: fbUser.uid,
      userId: fbUser.uid,
      name: updatedUser.name,
      avatar: updatedUser.avatar,
      city: updatedUser.city,
      lat: typeof updatedUser.lat === "number" ? roundPublicCoord(updatedUser.lat) : null,
      lng: typeof updatedUser.lng === "number" ? roundPublicCoord(updatedUser.lng) : null,
      emailVerified: updatedUser.emailVerified,
      activity: params.activity || prevArt?.activity || "Bricolage",
      entityType: params.entityType || prevArt?.entityType || "particulier",
      companyName: sanitizeText(params.companyName, 120) || prevArt?.companyName || "",
      description: prevArt?.description || "",
      skills: prevArt?.skills || [],
      availability: prevArt?.availability || { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
      views: prevArt?.views ?? 0,
      completedJobs: prevArt?.completedJobs ?? 0,
      createdAt: prevArt?.createdAt || now,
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

// ── Réinitialisation mot de passe ────────────────────────────
export async function resetPasswordFirebase(contact: string): Promise<void> {
  const contactCheck = validateContact(contact);
  if (!contactCheck.ok) {
    throw new Error("Veuillez d'abord saisir votre adresse email pour recevoir le lien.");
  }
  if (contactCheck.kind === "phone") {
    throw new Error(
      "La réinitialisation par email s'applique uniquement aux comptes créés avec une adresse email."
    );
  }
  const limit = checkRateLimit(`fb:reset:${contactCheck.value}`, 3, AUTH_WINDOW_MS);
  if (!limit.allowed) {
    throw new Error("Trop de demandes de réinitialisation. Patientez quelques minutes.");
  }
  try {
    await sendPasswordResetEmail(auth, contactCheck.value);
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    if (code === "auth/too-many-requests") {
      throw new Error("Trop de demandes. Patientez quelques minutes avant de réessayer.");
    }
    if (code === "auth/invalid-email") {
      throw new Error("Adresse email invalide.");
    }
    throw e;
  }
}

export async function updateEmailFirebase(
  newEmail: string,
  currentPassword?: string
): Promise<{ status: "verification_sent" | "updated"; email: string }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  const emailCheck = validateEmail(newEmail);
  if (!emailCheck.ok) throw new Error(emailCheck.error);
  const normalized = emailCheck.value;

  if (!isSyntheticPhoneEmail(fbUser.email) && fbUser.email?.toLowerCase() === normalized) {
    throw new Error("Cette adresse email est déjà associée à votre compte.");
  }

  const hasPasswordProvider = fbUser.providerData.some((p) => p.providerId === "password");
  if (hasPasswordProvider && !isSyntheticPhoneEmail(fbUser.email)) {
    if (!currentPassword) {
      throw new Error("Saisissez votre mot de passe actuel pour modifier l'adresse email.");
    }
    const cred = EmailAuthProvider.credential(fbUser.email || "", currentPassword);
    try {
      await reauthenticateWithCredential(fbUser, cred);
    } catch (e: unknown) {
      const code = (e as { code?: string }).code;
      if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential" ||
        code === "auth/invalid-login-credentials"
      ) {
        throw new Error("Mot de passe actuel incorrect.");
      }
      throw e;
    }
  }

  try {
    await verifyBeforeUpdateEmail(fbUser, normalized);
    return { status: "verification_sent", email: normalized };
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    if (code === "auth/requires-recent-login") {
      throw new Error("Pour votre sécurité, reconnectez-vous ou saisissez votre mot de passe actuel.");
    }
    if (code === "auth/email-already-in-use") {
      throw new Error("Cette adresse email est déjà utilisée par un autre compte.");
    }
    if (code === "auth/invalid-email") {
      throw new Error("Format d'adresse email invalide.");
    }
    if (code === "auth/operation-not-allowed") {
      try {
        await updateEmail(fbUser, normalized);
        await updateDoc(doc(firestore, "users", fbUser.uid), {
          email: normalized,
          emailVerified: false,
        });
        invalidateUserSessionCache();
        return { status: "updated", email: normalized };
      } catch (inner: unknown) {
        const innerCode = (inner as { code?: string }).code;
        if (innerCode === "auth/email-already-in-use") {
          throw new Error("Cette adresse email est déjà utilisée par un autre compte.");
        }
        throw inner;
      }
    }
    throw e;
  }
}

// ── Mise à jour identité / localisation / espaces ───────────
export async function updateUserProfileFirebase(patch: {
  name?: string;
  phone?: string;
  city?: string;
  bio?: string;
  avatar?: string;
  lat?: number | null;
  lng?: number | null;
}): Promise<UserDoc> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  const userRef = doc(firestore, "users", fbUser.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error("Profil introuvable.");
  const current = snap.data() as UserDoc;

  const nextPatch: Partial<UserDoc> = {};
  if (typeof patch.name === "string" && patch.name.trim()) {
    nextPatch.name = sanitizeText(patch.name, 120);
  }
  if (typeof patch.phone === "string") {
    const rawPhone = patch.phone.trim();
    if (rawPhone) {
      const phoneCheck = validatePhone(rawPhone);
      if (!phoneCheck.ok) throw new Error(phoneCheck.error);
      nextPatch.phone = phoneCheck.value;
    } else if (current.email) {
      nextPatch.phone = "";
    } else {
      throw new Error("Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte.");
    }
  }
  if (typeof patch.city === "string") {
    nextPatch.city = sanitizeText(patch.city, 100);
  }
  if (typeof patch.lat === "number" && typeof patch.lng === "number" && isValidGeoPoint(patch.lat, patch.lng)) {
    nextPatch.lat = patch.lat;
    nextPatch.lng = patch.lng;
    nextPatch.geoUpdatedAt = new Date().toISOString();
    nextPatch.geoSource = "city";
  } else if (typeof patch.city === "string" && patch.city.trim()) {
    const resolved = lookupCityCoords(patch.city) ?? (await geocodeCity(patch.city));
    if (resolved) {
      nextPatch.city = resolved.city;
      nextPatch.lat = resolved.lat;
      nextPatch.lng = resolved.lng;
      nextPatch.geoUpdatedAt = new Date().toISOString();
      nextPatch.geoSource = "city";
    }
  }
  if (typeof patch.bio === "string") {
    nextPatch.bio = sanitizeText(patch.bio, 1000);
  }
  if (patch.avatar !== undefined) {
    const avatarCheck = validateImageUrl(patch.avatar);
    if (!avatarCheck.ok) throw new Error(avatarCheck.error);
    nextPatch.avatar = avatarCheck.value;
  }

  await updateDoc(userRef, nextPatch);
  const updated = { ...current, ...nextPatch };
  invalidateUserSessionCache();

  // Synchroniser les champs publics affichés si l'espace Artisan est activé
  // Coordonnées publiques arrondies (~1 km) pour préserver la confidentialité du domicile
  if (updated.spaces?.includes("artisan")) {
    const artisanRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artisanRef);
    if (artSnap.exists()) {
      await updateDoc(artisanRef, {
        name: updated.name,
        avatar: updated.avatar,
        city: updated.city,
        ...(typeof updated.lat === "number" && typeof updated.lng === "number" && isValidGeoPoint(updated.lat, updated.lng)
          ? { lat: roundPublicCoord(updated.lat), lng: roundPublicCoord(updated.lng) }
          : {}),
      });
    }
  }
  return updated;
}

export async function updateGeoFirebase(coords: {
  lat: number;
  lng: number;
  city?: string;
  accuracy?: number;
  source?: "gps" | "city";
}): Promise<{ ok: true; city: string; lat: number; lng: number }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  const geoLimit = checkRateLimit(`fb:geo:${fbUser.uid}`, 12, 15 * 60 * 1000);
  if (!geoLimit.allowed) {
    throw new Error("Trop de changements de localisation en peu de temps. Patientez quelques minutes.");
  }

  const reading = validateGpsReading({
    lat: coords.lat,
    lng: coords.lng,
    accuracy: coords.source === "city" ? undefined : coords.accuracy,
  });
  if (!reading.ok) {
    throw new Error(reading.error);
  }

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);
  const current = userSnap.exists() ? (userSnap.data() as UserDoc) : null;

  if (current && coords.source !== "city") {
    const jump = detectLocationJumpKm(current, reading.lat, reading.lng);
    if (jump.suspicious) {
      throw new Error(
        `Changement brutal de position détecté (${Math.round(jump.distanceKm)} km en quelques minutes, VPN ou émulateur). Sélectionnez votre ville manuellement.`
      );
    }
  }

  let resolvedCity = typeof coords.city === "string" ? sanitizeText(coords.city, 100) : "";
  if (!resolvedCity) {
    const rev = await reverseGeocodeCoords(reading.lat, reading.lng);
    resolvedCity = rev?.label || `Zone GPS (${reading.lat.toFixed(3)}, ${reading.lng.toFixed(3)})`;
  }

  const now = new Date().toISOString();
  const userPatch: Record<string, unknown> = {
    lat: reading.lat,
    lng: reading.lng,
    geoUpdatedAt: now,
    geoSource: coords.source === "city" ? "city" : "gps",
  };
  if (resolvedCity) userPatch.city = resolvedCity;
  await updateDoc(userRef, userPatch);
  invalidateUserSessionCache();

  const artSnap = await getDoc(doc(firestore, "artisanProfiles", fbUser.uid));
  if (artSnap.exists()) {
    const publicPatch: Record<string, unknown> = {
      lat: roundPublicCoord(reading.lat),
      lng: roundPublicCoord(reading.lng),
    };
    if (resolvedCity) publicPatch.city = resolvedCity;
    await updateDoc(doc(firestore, "artisanProfiles", fbUser.uid), publicPatch);
  }
  return { ok: true, city: resolvedCity, lat: reading.lat, lng: reading.lng };
}

export async function activateSpaceFirebase(
  space: Space,
  profile?: {
    activity?: string;
    entityType?: "particulier" | "entreprise";
    companyName?: string;
    description?: string;
    skills?: string[];
    availability?: { days: string[]; hours: string };
  }
): Promise<{ spaces: Space[] }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  const userRef = doc(firestore, "users", fbUser.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error("Profil introuvable.");
  const userDoc = snap.data() as UserDoc;

  const spaces = Array.from(new Set([...(userDoc.spaces || []), space])) as Space[];
  await updateDoc(userRef, { spaces });
  invalidateUserSessionCache();

  if (space === "artisan") {
    const artRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artRef);
    const prevArt = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
    const artisanDoc: ArtisanProfileDoc = {
      id: fbUser.uid,
      userId: fbUser.uid,
      name: userDoc.name,
      avatar: userDoc.avatar,
      city: userDoc.city,
      lat: typeof userDoc.lat === "number" ? roundPublicCoord(userDoc.lat) : null,
      lng: typeof userDoc.lng === "number" ? roundPublicCoord(userDoc.lng) : null,
      emailVerified: userDoc.emailVerified,
      activity: sanitizeText(profile?.activity || prevArt?.activity || "Bricolage", 80) || "Bricolage",
      entityType: profile?.entityType
        ? profile.entityType === "entreprise"
          ? "entreprise"
          : "particulier"
        : prevArt?.entityType ?? "particulier",
      companyName:
        profile?.companyName !== undefined
          ? sanitizeText(profile.companyName, 120)
          : prevArt?.companyName ?? "",
      description:
        profile?.description !== undefined
          ? sanitizeText(profile.description, 2000)
          : prevArt?.description ?? "",
      skills:
        profile?.skills !== undefined
          ? profile.skills.map((s) => sanitizeText(s, 50)).filter(Boolean).slice(0, 20)
          : prevArt?.skills ?? [],
      availability:
        profile?.availability ?? prevArt?.availability ?? { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
      views: prevArt?.views ?? 0,
      completedJobs: prevArt?.completedJobs ?? 0,
      createdAt: prevArt?.createdAt ?? new Date().toISOString(),
    };
    await setDoc(artRef, artisanDoc, { merge: true });
  }

  return { spaces };
}

// ── Présence en temps réel (En ligne / Hors ligne) ───────────
export type PresenceState = {
  online: boolean;
  lastSeen: number | null;
};

export function subscribePresenceSession(uid: string): () => void {
  if (!uid || typeof window === "undefined") return () => {};
  const userPresenceRef = ref(rtdb, `presence/${uid}`);
  const connectedRef = ref(rtdb, ".info/connected");

  const writeOnline = () => {
    set(userPresenceRef, { online: true, lastSeen: Date.now() }).catch(() => {});
  };

  writeOnline();
  const unsub = onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      onDisconnect(userPresenceRef)
        .set({ online: false, lastSeen: Date.now() })
        .then(writeOnline, writeOnline);
    }
  });

  const heartbeat = window.setInterval(writeOnline, 45_000);
  const onVis = () => {
    if (document.visibilityState === "visible") writeOnline();
  };
  document.addEventListener("visibilitychange", onVis);

  return () => {
    unsub();
    window.clearInterval(heartbeat);
    document.removeEventListener("visibilitychange", onVis);
  };
}

export function subscribeUserPresence(
  userId: string,
  cb: (state: PresenceState) => void
): () => void {
  if (!userId) {
    cb({ online: false, lastSeen: null });
    return () => {};
  }
  const userRef = ref(rtdb, `presence/${userId}`);
  return onValue(
    userRef,
    (snap) => {
      const val = snap.val() as { online?: unknown; lastSeen?: unknown } | null;
      if (!val || typeof val !== "object") {
        cb({ online: false, lastSeen: null });
        return;
      }
      const lastSeen = typeof val.lastSeen === "number" ? val.lastSeen : null;
      const stale = lastSeen !== null && Date.now() - lastSeen > 3 * 60_000;
      cb({
        online: val.online === true && !stale,
        lastSeen,
      });
    },
    () => cb({ online: false, lastSeen: null })
  );
}

// ── Déconnexion ─────────────────────────────────────────────
function raceTimeout(promise: Promise<unknown>, ms: number): Promise<void> {
  return Promise.race([
    promise.then(() => undefined, () => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}

export async function logoutFirebase(): Promise<void> {
  invalidateUserSessionCache();
  if (auth.currentUser) {
    // Borne l'écriture RTDB à 700ms max pour ne jamais bloquer la déconnexion (offline/pare-feu)
    await raceTimeout(
      set(ref(rtdb, `presence/${auth.currentUser.uid}`), {
        online: false,
        lastSeen: Date.now(),
      }),
      700
    );
  }
  await raceTimeout(signOut(auth), 2000);
}

// ── Récupération de la session courante (Me) + Cache rapide ──
let cachedUserDoc: { uid: string; doc: UserDoc; ts: number } | null = null;
let inFlightMe: Promise<MeResponse | null> | null = null;

export function invalidateUserSessionCache(): void {
  cachedUserDoc = null;
  inFlightMe = null;
}

export async function getCachedUserDoc(uid: string): Promise<UserDoc | null> {
  if (cachedUserDoc && cachedUserDoc.uid === uid && Date.now() - cachedUserDoc.ts < 8_000) {
    return cachedUserDoc.doc;
  }
  const snap = await getDoc(doc(firestore, "users", uid));
  if (!snap.exists()) return null;
  const userDoc = snap.data() as UserDoc;
  cachedUserDoc = { uid, doc: userDoc, ts: Date.now() };
  return userDoc;
}

export async function getCurrentUserFirebase(): Promise<MeResponse | null> {
  const currentUser = await waitForAuthUser();
  if (!currentUser) {
    invalidateUserSessionCache();
    return null;
  }

  if (inFlightMe) return inFlightMe;

  inFlightMe = (async () => {
    const userSnap = await getDoc(doc(firestore, "users", currentUser.uid));
    if (!userSnap.exists()) return null;

    let user = userSnap.data() as UserDoc;
    // Synchronise si l'email Auth a été confirmé après verification email
    if (
      currentUser.email &&
      !isSyntheticPhoneEmail(currentUser.email) &&
      (currentUser.email !== user.email || currentUser.emailVerified !== user.emailVerified)
    ) {
      user = {
        ...user,
        email: currentUser.email,
        emailVerified: currentUser.emailVerified,
      };
      updateDoc(doc(firestore, "users", currentUser.uid), {
        email: currentUser.email,
        emailVerified: currentUser.emailVerified,
      }).catch(() => {});
    }
    cachedUserDoc = { uid: currentUser.uid, doc: user, ts: Date.now() };

    const isArtisan = Boolean(user.spaces?.includes("artisan"));
    const [artSnap, counts] = await Promise.all([
      isArtisan ? getDoc(doc(firestore, "artisanProfiles", currentUser.uid)) : Promise.resolve(null),
      Promise.all([
        getDocs(query(collection(firestore, "notifications"), where("userId", "==", currentUser.uid), where("read", "==", false))),
        getDocs(query(collection(firestore, "messages"), where("receiverId", "==", currentUser.uid), where("read", "==", false))),
        getDocs(query(collection(firestore, "favorites"), where("userId", "==", currentUser.uid))),
      ]).catch(() => null),
    ]);

    let artisanProfile: MeArtisan | null = null;
    if (artSnap && artSnap.exists()) {
      const data = artSnap.data() as ArtisanProfileDoc;
      artisanProfile = {
        id: data.id,
        userId: data.userId,
        activity: data.activity,
        entityType: data.entityType,
        companyName: data.companyName,
        description: data.description,
        skills: data.skills || [],
        availability: data.availability || { days: [], hours: "9h - 18h" },
        views: data.views ?? 0,
        completedJobs: data.completedJobs ?? 0,
        createdAt: data.createdAt,
      };
    }

    return {
      user,
      spaces: user.spaces || ["client"],
      artisanProfile,
      counts: {
        notifications: counts ? counts[0].size : 0,
        messages: counts ? counts[1].size : 0,
        favorites: counts ? counts[2].size : 0,
      },
    };
  })().finally(() => {
    inFlightMe = null;
  });

  return inFlightMe;
}
