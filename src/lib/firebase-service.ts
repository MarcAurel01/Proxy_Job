import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  PhoneAuthProvider,
  RecaptchaVerifier,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut,
  signInWithPopup,
  updatePhoneNumber,
  verifyBeforeUpdateEmail,
  type ConfirmationResult,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  collection,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { onDisconnect, onValue, ref, serverTimestamp, set } from "firebase/database";
import { auth, firestore, getFirebaseAppCheckToken, rtdb } from "./firebase";
import { ADMIN_ROLES, type AdminRole } from "./admin-security";
import { getAdminApiBaseUrl } from "./admin-client";
import type {
  AuthResult,
  MeResponse,
  MeArtisan,
  MeUser,
  Space,
} from "./types";
import {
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
  validatePassword,
  validatePhone,
  validateImageUrl,
  sanitizeText,
  isSyntheticPhoneEmail,
  toE164Phone,
} from "./validation";
import { checkRateLimit, resetRateLimit } from "./rate-limit";
import { normalizeCurrency, type CurrencyCode } from "./currency";
import {
  isValidProxyjobId,
  looksLikeProxyjobId,
} from "./proxyjob-id";

const AUTH_WINDOW_MS = 15 * 60 * 1000;

export interface UserDoc {
  id: string;
  proxyjob_id?: string;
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
  currency?: CurrencyCode;
  emailVerified: boolean;
  phoneVerified: boolean;
  spaces: Space[];
  createdAt: string;
}

export interface ArtisanProfileDoc {
  id: string;
  userId: string;
  proxyjob_id?: string;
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
  visible?: boolean;
  createdAt: string;
}

export function isUserRecordBlocked(u: Record<string, unknown> | null | undefined): {
  blocked: boolean;
  reason: string;
} {
  if (!u) return { blocked: false, reason: "" };
  if (u.deletedPermanent === true || u.status === "deleted_permanent") {
    return {
      blocked: true,
      reason: "Ce compte a été supprimé définitivement par l'administration.",
    };
  }
  if (u.banned === true || u.status === "banned") {
    return {
      blocked: true,
      reason:
        typeof u.suspensionReason === "string" && u.suspensionReason.trim()
          ? `Compte suspendu définitivement : ${u.suspensionReason.trim()}`
          : "Votre compte a été suspendu définitivement par la modération.",
    };
  }
  const susUntilMs =
    typeof u.suspendedUntilMs === "number"
      ? u.suspendedUntilMs
      : typeof u.suspendedUntil === "string"
        ? Date.parse(u.suspendedUntil)
        : 0;
  if (u.suspended === true || u.status === "suspended" || (susUntilMs > 0 && susUntilMs > Date.now())) {
    if (susUntilMs > 0 && susUntilMs <= Date.now() && u.suspended !== true) {
      return { blocked: false, reason: "" };
    }
    return {
      blocked: true,
      reason:
        typeof u.suspensionReason === "string" && u.suspensionReason.trim()
          ? `Compte temporairement suspendu : ${u.suspensionReason.trim()}`
          : "Votre compte est actuellement suspendu par la modération.",
    };
  }
  return { blocked: false, reason: "" };
}

function savePendingArtisanDraft(
  uid: string,
  artisanDoc: Omit<ArtisanProfileDoc, "proxyjob_id">
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `pj_pending_artisan_${uid}`,
      JSON.stringify({
        activity: artisanDoc.activity,
        entityType: artisanDoc.entityType,
        companyName: artisanDoc.companyName,
      })
    );
  } catch {
    // ignoré
  }
}

function consumePendingArtisanDraft(
  uid: string
): Partial<Pick<ArtisanProfileDoc, "activity" | "entityType" | "companyName">> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`pj_pending_artisan_${uid}`);
    if (!raw) return null;
    window.sessionStorage.removeItem(`pj_pending_artisan_${uid}`);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      activity: typeof parsed.activity === "string" ? parsed.activity : "Bricolage",
      entityType: parsed.entityType === "entreprise" ? "entreprise" : "particulier",
      companyName: typeof parsed.companyName === "string" ? parsed.companyName : "",
    };
  } catch {
    return null;
  }
}

async function allocateServerProxyjobId(fbUser: FirebaseUser | null): Promise<string> {
  if (!fbUser) {
    throw new Error("Session expirée : reconnectez-vous pour obtenir votre identifiant ProxyJob.");
  }
  const [idToken, appCheckToken] = await Promise.all([
    fbUser.getIdToken(),
    getFirebaseAppCheckToken().catch(() => null),
  ]);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    "Content-Type": "application/json",
  };
  if (appCheckToken) {
    headers["X-Firebase-AppCheck"] = appCheckToken;
  }
  const res = await fetch(`${getAdminApiBaseUrl()}/api/public/proxyjob-id`, {
    method: "POST",
    headers,
    body: "{}",
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; proxyjobId?: string; error?: string };
  if (!res.ok || !isValidProxyjobId(data.proxyjobId)) {
    throw new Error(
      data.error ||
        "Impossible d'attribuer votre identifiant permanent ProxyJob côté serveur. Réessayez."
    );
  }
  return data.proxyjobId;
}

function buildPublicUserPayload(
  uid: string,
  userDoc: Partial<UserDoc> & { proxyjob_id: string }
) {
  const spaces = Array.isArray(userDoc.spaces) ? userDoc.spaces : ["client"];
  const rawAvatar = typeof userDoc.avatar === "string" ? userDoc.avatar : "";
  const safeAvatar = rawAvatar.length <= 340_000 ? rawAvatar || null : null;
  const cleanName = sanitizeText(userDoc.name || "Utilisateur", 150) || "Utilisateur";
  const cleanCity = userDoc.city ? sanitizeText(userDoc.city, 150) || null : null;
  return {
    id: uid,
    proxyjob_id: userDoc.proxyjob_id,
    name: cleanName,
    city: cleanCity,
    avatar: safeAvatar,
    isClient: spaces.includes("client"),
    isArtisan: spaces.includes("artisan"),
    updatedAt: new Date().toISOString(),
  };
}

function toMeUser(userDoc: UserDoc & { proxyjob_id: string }): MeUser {
  return {
    id: userDoc.id,
    proxyjob_id: userDoc.proxyjob_id,
    email: userDoc.email,
    phone: userDoc.phone,
    name: userDoc.name,
    bio: userDoc.bio || null,
    avatar: userDoc.avatar || null,
    city: userDoc.city || null,
    lat: userDoc.lat ?? null,
    lng: userDoc.lng ?? null,
    geoUpdatedAt: userDoc.geoUpdatedAt ?? null,
    geoSource: userDoc.geoSource ?? "unset",
    currency: normalizeCurrency(userDoc.currency),
    emailVerified: userDoc.emailVerified,
    phoneVerified: userDoc.phoneVerified,
    createdAt: userDoc.createdAt,
  };
}

async function persistUserAtomic(params: {
  uid: string;
  fbUser?: FirebaseUser | null;
  baseUserDoc: Omit<UserDoc, "proxyjob_id">;
  artisanDoc?: Omit<ArtisanProfileDoc, "proxyjob_id"> | null;
}): Promise<UserDoc & { proxyjob_id: string }> {
  const { uid, baseUserDoc, artisanDoc } = params;
  const fbUser = params.fbUser ?? auth.currentUser;
  const userRef = doc(firestore, "users", uid);
  const publicRef = doc(firestore, "publicUsers", uid);
  const artisanRef = doc(firestore, "artisanProfiles", uid);

  const existingSnap = await getDoc(userRef);
  const existing = existingSnap.exists() ? (existingSnap.data() as UserDoc) : null;
  const blocked = isUserRecordBlocked(existing as Record<string, unknown> | null);
  if (blocked.blocked) {
    throw new Error(blocked.reason);
  }

  const now = new Date().toISOString();
  if (!existing) {
    await setDoc(userRef, {
      ...baseUserDoc,
      id: uid,
      proxyjob_id: "",
      createdAt: baseUserDoc.createdAt || now,
    });
  }

  let assignedId = existing && isValidProxyjobId(existing.proxyjob_id) ? existing.proxyjob_id : "";
  if (!assignedId) {
    assignedId = await allocateServerProxyjobId(fbUser);
  }

  const finalUser: UserDoc & { proxyjob_id: string } = {
    ...(existing ?? baseUserDoc),
    id: uid,
    proxyjob_id: assignedId,
    createdAt: existing?.createdAt || baseUserDoc.createdAt || now,
  };

  const canPublishPublic = Boolean(fbUser && !isEmailVerificationPending(fbUser));
  if (canPublishPublic) {
    await setDoc(publicRef, buildPublicUserPayload(uid, finalUser), { merge: true });
    if (artisanDoc) {
      await setDoc(
        artisanRef,
        {
          ...artisanDoc,
          id: uid,
          userId: uid,
          proxyjob_id: assignedId,
        },
        { merge: true }
      );
    }
  } else if (artisanDoc) {
    savePendingArtisanDraft(uid, artisanDoc);
  }

  return finalUser;
}

async function ensureProxyjobIdAtomic(
  uid: string,
  current: UserDoc
): Promise<UserDoc & { proxyjob_id: string }> {
  if (isValidProxyjobId(current.proxyjob_id)) {
    return current as UserDoc & { proxyjob_id: string };
  }
  const assignedId = await allocateServerProxyjobId(auth.currentUser);
  return {
    ...current,
    id: uid,
    proxyjob_id: assignedId,
  };
}

function syncPublicUserQuiet(uid: string, userDoc: UserDoc) {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== uid || isEmailVerificationPending(fbUser)) return;
  if (isUserRecordBlocked(userDoc as unknown as Record<string, unknown>).blocked) return;
  if (!isValidProxyjobId(userDoc.proxyjob_id)) return;
  setDoc(
    doc(firestore, "publicUsers", uid),
    buildPublicUserPayload(uid, userDoc as UserDoc & { proxyjob_id: string }),
    { merge: true }
  ).catch(() => {});
}

/**
 * Attend que Firebase Auth ait restauré la session persistée après rechargement.
 */
export async function waitForAuthUser(): Promise<FirebaseUser | null> {
  await auth.authStateReady();
  return auth.currentUser;
}

/**
 * Déclenche une seule fois par session navigateur le message de bienvenue serveur
 * (notification interne `welcome_${uid}` + e-mail de bienvenue idempotent si Resend configuré).
 */
export async function triggerWelcomeOnce(): Promise<void> {
  if (typeof window === "undefined") return;
  const fbUser = await waitForAuthUser();
  if (!fbUser || isEmailVerificationPending(fbUser)) return;
  const apiBase = getAdminApiBaseUrl();
  if (!apiBase) return;
  const flagKey = `pj_welcome_sent_${fbUser.uid}`;
  try {
    if (window.sessionStorage.getItem(flagKey) === "1") return;
    window.sessionStorage.setItem(flagKey, "1");
  } catch {
    // sessionStorage bloqué : continue sans bloquer l'UX
  }
  try {
    const idToken = await fbUser.getIdToken();
    await fetch(`${apiBase}/api/public/welcome`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: "{}",
      cache: "no-store",
    });
  } catch {
    // Non bloquant : sera retenté lors de la prochaine session
  }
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
  const pwdCheck = validatePassword(password);
  if (!pwdCheck.ok) throw new Error(pwdCheck.error);

  const authEmail = contactCheck.kind === "email" ? contactCheck.value : contactCheck.authEmail;

  const spaces: Space[] = [];
  if (role === "client" || role === "both") spaces.push("client");
  if (role === "artisan" || role === "both") spaces.push("artisan");

  const cleanName = sanitizeText(name, 120) || "Utilisateur";
  const cleanActivity = sanitizeText(activity || "Bricolage", 80) || "Bricolage";
  const cleanCompany = sanitizeText(companyName, 120);
  const cleanPhoneInput = sanitizeText(phone, 30);

  const regLimit = checkRateLimit(`fb:register`, 5, 60 * 60 * 1000);
  if (!regLimit.allowed) {
    throw new Error("Trop de tentatives d'inscription. Patientez quelques minutes avant de réessayer.");
  }

  invalidateUserSessionCache();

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
  let verificationEmailSent = contactCheck.kind !== "email";
  if (contactCheck.kind === "email") {
    try {
      await sendEmailVerification(fbUser);
      verificationEmailSent = true;
    } catch {
      verificationEmailSent = false;
    }
  }

  const now = new Date().toISOString();
  const baseUserDoc: Omit<UserDoc, "proxyjob_id"> = {
    id: fbUser.uid,
    email: contactCheck.kind === "email" ? contactCheck.value : "",
    name: cleanName,
    phone: contactCheck.kind === "phone" ? contactCheck.value : cleanPhoneInput,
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

  const artisanDoc: Omit<ArtisanProfileDoc, "proxyjob_id"> | null = spaces.includes("artisan")
    ? {
        id: fbUser.uid,
        userId: fbUser.uid,
        name: baseUserDoc.name,
        avatar: baseUserDoc.avatar,
        city: baseUserDoc.city,
        lat: typeof baseUserDoc.lat === "number" ? roundPublicCoord(baseUserDoc.lat) : null,
        lng: typeof baseUserDoc.lng === "number" ? roundPublicCoord(baseUserDoc.lng) : null,
        emailVerified: baseUserDoc.emailVerified,
        activity: cleanActivity,
        entityType,
        companyName: cleanCompany,
        description: "",
        skills: [],
        availability: { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
        views: 0,
        completedJobs: 0,
        createdAt: now,
      }
    : null;

  // Attribution atomique côté transaction avec rollback Auth si l'écriture Firestore échoue
  let userDoc: UserDoc & { proxyjob_id: string };
  try {
    userDoc = await persistUserAtomic({
      uid: fbUser.uid,
      fbUser,
      baseUserDoc,
      artisanDoc,
    });
  } catch (err) {
    await fbUser.delete().catch(() => {});
    throw err;
  }

  const emailVerificationRequired = isEmailVerificationPending(fbUser);
  if (!emailVerificationRequired) {
    await raceTimeout(
      set(ref(rtdb, `presence/${fbUser.uid}`), {
        online: true,
        lastSeen: serverTimestamp(),
      }),
      700
    );
  }

  return {
    user: toMeUser(userDoc),
    token,
    spaces,
    emailVerificationRequired,
    verificationEmailSent,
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

  invalidateUserSessionCache();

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
  let userDoc: UserDoc & { proxyjob_id: string };

  if (userSnap.exists()) {
    const rawUser = userSnap.data() as UserDoc;
    const blocked = isUserRecordBlocked(rawUser as unknown as Record<string, unknown>);
    if (blocked.blocked) {
      await signOut(auth).catch(() => {});
      throw new Error(blocked.reason);
    }
    userDoc = await ensureProxyjobIdAtomic(fbUser.uid, rawUser);
    syncPublicUserQuiet(fbUser.uid, userDoc);
  } else {
    const cleanEmail = isSyntheticPhoneEmail(fbUser.email) ? "" : fbUser.email || "";
    const fallbackName =
      fbUser.displayName || (cleanEmail ? cleanEmail.split("@")[0] : contactCheck.value);
    const avatarCheck = validateImageUrl(fbUser.photoURL ?? "");
    const safeAvatar = avatarCheck.ok ? avatarCheck.value : "";
    userDoc = await persistUserAtomic({
      uid: fbUser.uid,
      fbUser,
      baseUserDoc: {
        id: fbUser.uid,
        email: cleanEmail,
        name: fallbackName,
        phone: contactCheck.kind === "phone" ? contactCheck.value : fbUser.phoneNumber || "",
        bio: "",
        avatar: safeAvatar,
        city: "",
        lat: null,
        lng: null,
        geoSource: "unset",
        geoUpdatedAt: null,
        emailVerified: cleanEmail ? fbUser.emailVerified : false,
        phoneVerified: !!fbUser.phoneNumber,
        spaces: ["client"],
        createdAt: new Date().toISOString(),
      },
    });
  }

  const emailVerificationRequired = isEmailVerificationPending(fbUser);
  if (!emailVerificationRequired) {
    // Marquer l'utilisateur en ligne dans la Realtime Database (non bloquant)
    await raceTimeout(
      set(ref(rtdb, `presence/${fbUser.uid}`), {
        online: true,
        lastSeen: serverTimestamp(),
      }),
      700
    );
  }

  return {
    user: toMeUser(userDoc),
    token,
    spaces: userDoc.spaces || ["client"],
    emailVerificationRequired,
  };
}

// ── Connexion & Inscription via Google (Google Sign-In) ─────────
export async function loginWithGoogleFirebase(): Promise<AuthResult> {
  invalidateUserSessionCache();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const userCredential = await signInWithPopup(auth, provider);
  const fbUser = userCredential.user;
  const token = await fbUser.getIdToken();

  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);

  let userDoc: UserDoc & { proxyjob_id: string };
  let isNewUser = false;
  let needsProfileCompletion = false;

  const avatarCheck = validateImageUrl(fbUser.photoURL ?? "");
  const safeAvatar = avatarCheck.ok ? avatarCheck.value : "";

  if (userSnap.exists()) {
    const rawUser = userSnap.data() as UserDoc;
    const blocked = isUserRecordBlocked(rawUser as unknown as Record<string, unknown>);
    if (blocked.blocked) {
      await signOut(auth).catch(() => {});
      throw new Error(blocked.reason);
    }
    userDoc = await ensureProxyjobIdAtomic(fbUser.uid, rawUser);
    syncPublicUserQuiet(fbUser.uid, userDoc);
    // Complétion requise uniquement si les espaces d'utilisation n'ont pas encore été choisis
    if (!userDoc.spaces || userDoc.spaces.length === 0) {
      needsProfileCompletion = true;
    }
  } else {
    // Premier login Google : nouvel utilisateur avec identifiant ProxyJob unique
    isNewUser = true;
    needsProfileCompletion = true;
    const now = new Date().toISOString();
    userDoc = await persistUserAtomic({
      uid: fbUser.uid,
      fbUser,
      baseUserDoc: {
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
      },
    });
  }

  // Présence en temps réel (non bloquant)
  if (!isEmailVerificationPending(fbUser)) {
    await raceTimeout(
      set(ref(rtdb, `presence/${fbUser.uid}`), {
        online: true,
        lastSeen: serverTimestamp(),
      }),
      700
    );
  }

  return {
    user: toMeUser(userDoc),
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
  const ensured = existing
    ? await ensureProxyjobIdAtomic(fbUser.uid, existing)
    : await persistUserAtomic({
        uid: fbUser.uid,
        fbUser,
        baseUserDoc: {
          id: fbUser.uid,
          email: fbUser.email || "",
          name: sanitizeText(params.name, 120) || fbUser.displayName || "Utilisateur",
          phone: normalizedPhone || fbUser.phoneNumber || "",
          bio: "",
          avatar: safeAvatar,
          city: "",
          lat: null,
          lng: null,
          geoSource: "unset",
          geoUpdatedAt: null,
          emailVerified: fbUser.emailVerified,
          phoneVerified: !!fbUser.phoneNumber,
          spaces,
          createdAt: now,
        },
      });

  const updatedUser: UserDoc & { proxyjob_id: string } = {
    id: fbUser.uid,
    proxyjob_id: ensured.proxyjob_id,
    email: ensured.email || fbUser.email || "",
    name: sanitizeText(params.name, 120) || ensured.name || fbUser.displayName || "Utilisateur",
    phone: normalizedPhone || ensured.phone || fbUser.phoneNumber || "",
    bio: ensured.bio || "",
    avatar: safeAvatar,
    city: ensured.city || "",
    lat: ensured.lat ?? null,
    lng: ensured.lng ?? null,
    geoSource: ensured.geoSource ?? "unset",
    geoUpdatedAt: ensured.geoUpdatedAt ?? null,
    emailVerified: Boolean(fbUser.email && !isSyntheticPhoneEmail(fbUser.email) && fbUser.emailVerified),
    // Jamais marquer un numéro comme vérifié sans preuve Firebase Auth réelle
    phoneVerified: !!fbUser.phoneNumber,
    spaces,
    createdAt: ensured.createdAt || now,
  };

  const batch = writeBatch(firestore);
  batch.set(userRef, updatedUser, { merge: true });
  batch.set(doc(firestore, "publicUsers", fbUser.uid), buildPublicUserPayload(fbUser.uid, updatedUser), { merge: true });

  // Si artisan demandé, créer ou mettre à jour atomiquement en préservant l'identifiant unique partagé
  if (spaces.includes("artisan")) {
    const artisanRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artisanRef);
    const prevArt = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
    const cleanActivity = sanitizeText(params.activity || prevArt?.activity || "Bricolage", 80) || "Bricolage";
    const cleanCompany = sanitizeText(params.companyName, 120) || prevArt?.companyName || "";
    const publicLat = typeof updatedUser.lat === "number" ? roundPublicCoord(updatedUser.lat) : null;
    const publicLng = typeof updatedUser.lng === "number" ? roundPublicCoord(updatedUser.lng) : null;
    if (artSnap.exists()) {
      batch.update(artisanRef, {
        proxyjob_id: updatedUser.proxyjob_id,
        name: updatedUser.name,
        avatar: updatedUser.avatar,
        city: updatedUser.city,
        lat: publicLat,
        lng: publicLng,
        emailVerified: updatedUser.emailVerified,
        activity: cleanActivity,
        entityType: params.entityType || prevArt?.entityType || "particulier",
        companyName: cleanCompany,
      });
    } else {
      batch.set(artisanRef, {
        id: fbUser.uid,
        userId: fbUser.uid,
        proxyjob_id: updatedUser.proxyjob_id,
        name: updatedUser.name,
        avatar: updatedUser.avatar,
        city: updatedUser.city,
        lat: publicLat,
        lng: publicLng,
        emailVerified: updatedUser.emailVerified,
        activity: cleanActivity,
        entityType: params.entityType || "particulier",
        companyName: cleanCompany,
        description: "",
        skills: [],
        availability: { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
        views: 0,
        completedJobs: 0,
        createdAt: now,
      });
    }
  }
  await batch.commit();

  return {
    user: toMeUser(updatedUser),
    token,
    spaces,
    isNewUser: false,
    needsProfileCompletion: false,
  };
}

// ── Réinitialisation mot de passe ────────────────────────────
export async function resetPasswordFirebase(contact: string): Promise<void> {
  if (looksLikeProxyjobId(contact)) {
    throw new Error(
      "L'identifiant ProxyJob (PJ-XXXXXXXX) ne peut pas servir à réinitialiser le mot de passe. Saisissez votre adresse email."
    );
  }
  const contactCheck = validateContact(contact);
  if (!contactCheck.ok) {
    throw new Error(contactCheck.error);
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
      throw new Error(
        "La modification d'adresse email exige la confirmation par lien de vérification Firebase Auth."
      );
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
  currency?: CurrencyCode | string;
}): Promise<UserDoc> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  if ("proxyjob_id" in patch || "proxyjobId" in patch) {
    throw new Error("L'identifiant ProxyJob est permanent et ne peut pas être modifié.");
  }

  const userRef = doc(firestore, "users", fbUser.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error("Profil introuvable.");
  const current = await ensureProxyjobIdAtomic(fbUser.uid, snap.data() as UserDoc);

  const nextPatch: Partial<UserDoc> = {};
  if (typeof patch.name === "string" && patch.name.trim()) {
    nextPatch.name = sanitizeText(patch.name, 120);
  }
  if (typeof patch.phone === "string") {
    const rawPhone = patch.phone.trim();
    if (rawPhone) {
      const phoneCheck = validatePhone(rawPhone);
      if (!phoneCheck.ok) throw new Error(phoneCheck.error);
      const nextE164 = toE164Phone(phoneCheck.value);
      const currE164 = current.phone ? toE164Phone(current.phone) : "";
      if (nextE164 !== currE164) {
        nextPatch.phone = nextE164;
        nextPatch.phoneVerified = false;
      }
    } else if (current.email) {
      if (current.phone !== "") {
        nextPatch.phone = "";
        nextPatch.phoneVerified = false;
      }
    } else {
      throw new Error("Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte.");
    }
  }
  if (typeof patch.city === "string") {
    nextPatch.city = sanitizeText(patch.city, 100);
  }
  if (patch.lat === null && patch.lng === null) {
    nextPatch.lat = null;
    nextPatch.lng = null;
    nextPatch.geoUpdatedAt = null;
    nextPatch.geoSource = "unset";
  } else if (typeof patch.lat === "number" && typeof patch.lng === "number" && isValidGeoPoint(patch.lat, patch.lng)) {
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
  if (patch.currency !== undefined) {
    nextPatch.currency = normalizeCurrency(patch.currency);
  }

  const updated = { ...current, ...nextPatch };
  const batch = writeBatch(firestore);
  batch.update(userRef, nextPatch);
  batch.set(doc(firestore, "publicUsers", fbUser.uid), buildPublicUserPayload(fbUser.uid, updated), { merge: true });

  // Synchroniser les champs publics affichés si l'espace Artisan est activé
  // Coordonnées publiques arrondies (~1 km) pour préserver la confidentialité du domicile
  if (updated.spaces?.includes("artisan")) {
    const artisanRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artisanRef);
    if (artSnap.exists()) {
      const geoFields =
        updated.lat === null && updated.lng === null
          ? { lat: null, lng: null }
          : typeof updated.lat === "number" && typeof updated.lng === "number" && isValidGeoPoint(updated.lat, updated.lng)
            ? { lat: roundPublicCoord(updated.lat), lng: roundPublicCoord(updated.lng) }
            : {};
      batch.update(artisanRef, {
        name: updated.name,
        avatar: updated.avatar,
        city: updated.city,
        ...geoFields,
      });
    }
  }
  await batch.commit();
  invalidateUserSessionCache();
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

  let resolvedCity = typeof coords.city === "string" ? sanitizeText(coords.city, 100) : "";
  if (!resolvedCity) {
    const rev = await reverseGeocodeCoords(reading.lat, reading.lng);
    resolvedCity = sanitizeText(
      rev?.label || `Zone GPS (${reading.lat.toFixed(3)}, ${reading.lng.toFixed(3)})`,
      100
    );
  }

  const now = new Date().toISOString();
  const userPatch: Record<string, unknown> = {
    lat: reading.lat,
    lng: reading.lng,
    geoUpdatedAt: now,
    geoSource: coords.source === "city" ? "city" : "gps",
  };
  if (resolvedCity) userPatch.city = resolvedCity;
  const batch = writeBatch(firestore);
  batch.update(userRef, userPatch);
  if (current && isValidProxyjobId(current.proxyjob_id)) {
    const nextUser = { ...current, ...userPatch } as UserDoc & { proxyjob_id: string };
    batch.set(doc(firestore, "publicUsers", fbUser.uid), buildPublicUserPayload(fbUser.uid, nextUser), { merge: true });
  }

  const artSnap = await getDoc(doc(firestore, "artisanProfiles", fbUser.uid));
  if (artSnap.exists()) {
    const publicPatch: Record<string, unknown> = {
      lat: roundPublicCoord(reading.lat),
      lng: roundPublicCoord(reading.lng),
    };
    if (resolvedCity) publicPatch.city = resolvedCity;
    batch.update(doc(firestore, "artisanProfiles", fbUser.uid), publicPatch);
  }
  await batch.commit();
  invalidateUserSessionCache();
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
  const userDoc = await ensureProxyjobIdAtomic(fbUser.uid, snap.data() as UserDoc);

  const spaces = Array.from(new Set([...(userDoc.spaces || []), space])) as Space[];
  const nextUser = { ...userDoc, spaces };
  const batch = writeBatch(firestore);
  batch.update(userRef, { spaces });
  batch.set(doc(firestore, "publicUsers", fbUser.uid), buildPublicUserPayload(fbUser.uid, nextUser), { merge: true });

  if (space === "artisan") {
    const artRef = doc(firestore, "artisanProfiles", fbUser.uid);
    const artSnap = await getDoc(artRef);
    const prevArt = artSnap.exists() ? (artSnap.data() as ArtisanProfileDoc) : null;
    const cleanActivity = sanitizeText(profile?.activity || prevArt?.activity || "Bricolage", 80) || "Bricolage";
    const cleanEntityType = profile?.entityType
      ? profile.entityType === "entreprise"
        ? "entreprise"
        : "particulier"
      : prevArt?.entityType ?? "particulier";
    const cleanCompany =
      profile?.companyName !== undefined
        ? sanitizeText(profile.companyName, 120)
        : prevArt?.companyName ?? "";
    const cleanDesc =
      profile?.description !== undefined
        ? sanitizeText(profile.description, 2000)
        : prevArt?.description ?? "";
    const cleanSkills =
      profile?.skills !== undefined
        ? profile.skills.map((s) => sanitizeText(s, 50)).filter(Boolean).slice(0, 20)
        : prevArt?.skills ?? [];
    const cleanAvailability = {
      days:
        profile?.availability && Array.isArray(profile.availability.days)
          ? profile.availability.days.map((d) => sanitizeText(d, 20)).filter(Boolean).slice(0, 7)
          : prevArt?.availability?.days ?? ["Lun", "Mar", "Mer", "Jeu", "Ven"],
      hours:
        profile?.availability && typeof profile.availability.hours === "string"
          ? sanitizeText(profile.availability.hours, 80) || "9h - 18h"
          : prevArt?.availability?.hours ?? "9h - 18h",
    };
    const publicLat = typeof userDoc.lat === "number" ? roundPublicCoord(userDoc.lat) : null;
    const publicLng = typeof userDoc.lng === "number" ? roundPublicCoord(userDoc.lng) : null;
    if (artSnap.exists()) {
      batch.update(artRef, {
        proxyjob_id: userDoc.proxyjob_id,
        name: userDoc.name,
        avatar: userDoc.avatar,
        city: userDoc.city,
        lat: publicLat,
        lng: publicLng,
        emailVerified: userDoc.emailVerified,
        activity: cleanActivity,
        entityType: cleanEntityType,
        companyName: cleanCompany,
        description: cleanDesc,
        skills: cleanSkills,
        availability: cleanAvailability,
      });
    } else {
      batch.set(artRef, {
        id: fbUser.uid,
        userId: fbUser.uid,
        proxyjob_id: userDoc.proxyjob_id,
        name: userDoc.name,
        avatar: userDoc.avatar,
        city: userDoc.city,
        lat: publicLat,
        lng: publicLng,
        emailVerified: userDoc.emailVerified,
        activity: cleanActivity,
        entityType: cleanEntityType,
        companyName: cleanCompany,
        description: cleanDesc,
        skills: cleanSkills,
        availability: cleanAvailability,
        views: 0,
        completedJobs: 0,
        createdAt: new Date().toISOString(),
      });
    }
  }

  await batch.commit();
  invalidateUserSessionCache();
  return { spaces };
}

// ── Présence en temps réel (En ligne / Hors ligne) ───────────
export type PresenceState = {
  online: boolean;
  lastSeen: number | null;
};

let serverTimeOffsetMs = 0;
let offsetSubscribed = false;
let rtdbConnected = false;

function ensureRtdbMetaListeners(): void {
  if (offsetSubscribed || typeof window === "undefined") return;
  offsetSubscribed = true;
  try {
    onValue(
      ref(rtdb, ".info/serverTimeOffset"),
      (snap) => {
        const val = snap.val();
        if (typeof val === "number" && Number.isFinite(val)) {
          serverTimeOffsetMs = val;
        }
      },
      () => {}
    );
    onValue(
      ref(rtdb, ".info/connected"),
      (snap) => {
        rtdbConnected = snap.val() === true;
      },
      () => {
        rtdbConnected = false;
      }
    );
  } catch {
    offsetSubscribed = false;
  }
}

export function getServerNowMs(): number {
  return Date.now() + serverTimeOffsetMs;
}

export function subscribePresenceSession(uid: string): () => void {
  if (!uid || typeof window === "undefined") return () => {};
  ensureRtdbMetaListeners();
  const userPresenceRef = ref(rtdb, `presence/${uid}`);
  const connectedRef = ref(rtdb, ".info/connected");

  const writeOnline = () => {
    set(userPresenceRef, { online: true, lastSeen: serverTimestamp() }).catch(() => {});
  };

  writeOnline();
  const unsub = onValue(connectedRef, (snap) => {
    if (snap.val() === true) {
      rtdbConnected = true;
      onDisconnect(userPresenceRef)
        .set({ online: false, lastSeen: serverTimestamp() })
        .then(writeOnline, writeOnline);
    } else {
      rtdbConnected = false;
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
  ensureRtdbMetaListeners();
  const userRef = ref(rtdb, `presence/${userId}`);
  const unsub = onValue(
    userRef,
    (snap) => {
      const val = snap.val() as { online?: unknown; lastSeen?: unknown } | null;
      if (!val || typeof val !== "object") {
        const isSelfConnected = Boolean(auth.currentUser?.uid === userId && rtdbConnected);
        cb({ online: isSelfConnected, lastSeen: null });
        return;
      }
      const lastSeen = typeof val.lastSeen === "number" ? val.lastSeen : null;
      const nowMs = getServerNowMs();
      const stale = lastSeen !== null && nowMs - lastSeen > 3 * 60_000;
      const isOnline =
        (val.online === true && !stale) ||
        Boolean(auth.currentUser?.uid === userId && rtdbConnected && val.online !== false);
      cb({
        online: isOnline,
        lastSeen,
      });
    },
    () => {
      const isSelfConnected = Boolean(auth.currentUser?.uid === userId && rtdbConnected);
      cb({ online: isSelfConnected, lastSeen: null });
    }
  );
  return unsub;
}

// ── Déconnexion ─────────────────────────────────────────────
function raceTimeout(promise: Promise<unknown>, ms: number): Promise<void> {
  return Promise.race([
    promise.then(() => undefined, () => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}

export function isEmailVerificationPending(fbUser: FirebaseUser | null | undefined): boolean {
  if (!fbUser) return false;
  if (fbUser.phoneNumber) return false;
  if (fbUser.email && !isSyntheticPhoneEmail(fbUser.email) && fbUser.emailVerified) {
    return false;
  }
  return true;
}

/**
 * Recharge l'utilisateur Firebase Auth courant pour vérifier s'il a cliqué sur
 * le lien de confirmation reçu par email, et synchronise Firestore le cas échéant.
 */
export async function refreshEmailVerificationStatus(): Promise<{ verified: boolean; email: string }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) {
    throw new Error("Session expirée. Reconnectez-vous avec votre email et mot de passe.");
  }
  await fbUser.reload();
  const refreshed = auth.currentUser ?? fbUser;
  const verified = Boolean(refreshed.emailVerified);
  if (verified) {
    await refreshed.getIdToken(true).catch(() => {});
    await updateDoc(doc(firestore, "users", refreshed.uid), { emailVerified: true }).catch(() => {});
    await updateDoc(doc(firestore, "artisanProfiles", refreshed.uid), { emailVerified: true }).catch(() => {});
    invalidateUserSessionCache();
  }
  return {
    verified,
    email: refreshed.email && !isSyntheticPhoneEmail(refreshed.email) ? refreshed.email : "",
  };
}

/**
 * Renvoie l'email de confirmation à l'utilisateur connecté non encore vérifié.
 */
export async function resendEmailVerification(): Promise<void> {
  const fbUser = await waitForAuthUser();
  if (!fbUser || !fbUser.email || isSyntheticPhoneEmail(fbUser.email)) {
    throw new Error("Session introuvable. Reconnectez-vous pour recevoir un nouveau lien.");
  }
  await fbUser.reload().catch(() => {});
  if (fbUser.emailVerified) return;
  try {
    await sendEmailVerification(fbUser);
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    if (code === "auth/too-many-requests") {
      throw new Error("Un email vient déjà d'être envoyé. Patientez quelques instants et vérifiez vos spams.");
    }
    throw new Error("Impossible d'envoyer l'email de vérification pour le moment. Réessayez.");
  }
}

export function mapPhoneAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/operation-not-allowed":
      return "La vérification par SMS n'est pas encore activée dans Firebase Authentication (Sign-in method > Téléphone).";
    case "auth/billing-not-enabled":
      return "L'envoi de SMS réels vers ce pays nécessite le forfait Blaze dans la console Firebase.";
    case "auth/quota-exceeded":
      return "Le quota d'envoi de SMS Firebase a été atteint. Réessayez plus tard.";
    case "auth/too-many-requests":
      return "Trop de demandes SMS. Patientez quelques minutes avant de réessayer.";
    case "auth/invalid-phone-number":
      return "Numéro invalide pour l'envoi SMS. Utilisez le format international (+indicatif, ex. +229 01 97 00 00 00).";
    case "auth/captcha-check-failed":
      return "La vérification anti-robot (reCAPTCHA) a échoué. Rechargez la page et réessayez.";
    case "auth/unauthorized-domain":
      return "Ce domaine n'est pas autorisé dans Firebase Authentication (Paramètres > Domaines autorisés).";
    case "auth/invalid-verification-code":
      return "Code SMS incorrect. Vérifiez les 6 chiffres reçus.";
    case "auth/code-expired":
      return "Ce code SMS a expiré. Demandez un nouveau code.";
    case "auth/credential-already-in-use":
    case "auth/account-exists-with-different-credential":
      return "Ce numéro de téléphone est déjà associé à un autre compte ProxyJob.";
    case "auth/requires-recent-login":
      return "Par sécurité, reconnectez-vous récemment avant de modifier ou vérifier ce numéro.";
    case "auth/user-disabled":
      return "Ce compte a été désactivé.";
    default:
      return (err as { message?: string })?.message || "Impossible d'envoyer ou de valider le code SMS. Réessayez.";
  }
}

async function withInvisibleRecaptcha<T>(
  containerId: string,
  action: (verifier: RecaptchaVerifier) => Promise<T>
): Promise<T> {
  if (typeof window === "undefined") {
    throw new Error("La vérification SMS doit être lancée depuis le navigateur.");
  }
  const container = document.getElementById(containerId);
  if (!container) {
    throw new Error("Conteneur reCAPTCHA introuvable. Rechargez la page et réessayez.");
  }
  container.innerHTML = "";
  auth.languageCode = "fr";
  const verifier = new RecaptchaVerifier(auth, containerId, { size: "invisible" });
  try {
    await verifier.render();
    return await action(verifier);
  } finally {
    try {
      verifier.clear();
    } catch {
      // ignoré
    }
    container.innerHTML = "";
  }
}

/**
 * Envoie un vrai code OTP SMS (Firebase Phone Auth + reCAPTCHA invisible) pour
 * lier ou vérifier le numéro de téléphone du compte connecté.
 */
export async function startPhoneVerificationFirebase(
  phoneInput: string,
  containerId: string
): Promise<{ e164: string; verificationId: string }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Non connecté");

  const check = validatePhone(phoneInput);
  if (!check.ok) throw new Error(check.error);
  const e164 = toE164Phone(check.value);

  const smsLimit = checkRateLimit(`fb:sms-verify:${fbUser.uid}`, 5, AUTH_WINDOW_MS);
  if (!smsLimit.allowed) {
    throw new Error("Trop de demandes de code SMS. Patientez quelques minutes avant de réessayer.");
  }

  try {
    const verificationId = await withInvisibleRecaptcha(containerId, async (verifier) => {
      const provider = new PhoneAuthProvider(auth);
      return await provider.verifyPhoneNumber(e164, verifier);
    });
    return { e164, verificationId };
  } catch (err) {
    throw new Error(mapPhoneAuthError(err));
  }
}

/**
 * Valide le code SMS à 6 chiffres et attache le numéro vérifié au compte
 * Firebase Auth + Firestore (`phoneVerified: true`).
 */
export async function confirmPhoneVerificationFirebase(
  verificationId: string,
  code: string,
  e164Phone: string
): Promise<{ phone: string; phoneVerified: true }> {
  const fbUser = await waitForAuthUser();
  if (!fbUser) throw new Error("Session expirée. Reconnectez-vous.");

  const cleanCode = String(code ?? "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Saisissez le code de confirmation à 6 chiffres reçu par SMS.");
  }

  try {
    const credential = PhoneAuthProvider.credential(verificationId, cleanCode);
    await updatePhoneNumber(fbUser, credential);
    await fbUser.reload();
    await fbUser.getIdToken(true);

    const verifiedPhone = fbUser.phoneNumber || e164Phone;
    await updateDoc(doc(firestore, "users", fbUser.uid), {
      phone: verifiedPhone,
      phoneVerified: true,
    });
    invalidateUserSessionCache();
    return { phone: verifiedPhone, phoneVerified: true };
  } catch (err) {
    throw new Error(mapPhoneAuthError(err));
  }
}

/**
 * Démarre une connexion/inscription directe par SMS OTP Firebase (`signInWithPhoneNumber`).
 */
export async function startPhoneLoginOtpFirebase(
  phoneInput: string,
  containerId: string
): Promise<{ e164: string; confirmation: ConfirmationResult }> {
  const check = validatePhone(phoneInput);
  if (!check.ok) throw new Error(check.error);
  const e164 = toE164Phone(check.value);

  const smsLimit = checkRateLimit(`fb:sms-login:${e164}`, 5, AUTH_WINDOW_MS);
  if (!smsLimit.allowed) {
    throw new Error("Trop de demandes de code SMS pour ce numéro. Patientez quelques minutes.");
  }

  try {
    const confirmation = await withInvisibleRecaptcha(containerId, async (verifier) => {
      return await signInWithPhoneNumber(auth, e164, verifier);
    });
    return { e164, confirmation };
  } catch (err) {
    throw new Error(mapPhoneAuthError(err));
  }
}

/**
 * Finalise la connexion SMS OTP Firebase et charge ou initialise le profil Firestore.
 */
export async function confirmPhoneLoginOtpFirebase(
  confirmation: ConfirmationResult,
  code: string
): Promise<AuthResult> {
  const cleanCode = String(code ?? "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Saisissez le code à 6 chiffres reçu par SMS.");
  }

  invalidateUserSessionCache();
  let fbUser: FirebaseUser;
  try {
    const userCredential = await confirmation.confirm(cleanCode);
    fbUser = userCredential.user;
  } catch (err) {
    throw new Error(mapPhoneAuthError(err));
  }

  const token = await fbUser.getIdToken();
  const userRef = doc(firestore, "users", fbUser.uid);
  const userSnap = await getDoc(userRef);

  let userDoc: UserDoc & { proxyjob_id: string };
  let isNewUser = false;
  let needsProfileCompletion = false;
  const verifiedPhone = fbUser.phoneNumber || "";

  if (userSnap.exists()) {
    const rawUser = userSnap.data() as UserDoc;
    const blocked = isUserRecordBlocked(rawUser as unknown as Record<string, unknown>);
    if (blocked.blocked) {
      await signOut(auth).catch(() => {});
      throw new Error(blocked.reason);
    }
    userDoc = await ensureProxyjobIdAtomic(fbUser.uid, rawUser);
    if (verifiedPhone && (!userDoc.phoneVerified || userDoc.phone !== verifiedPhone)) {
      userDoc = { ...userDoc, phone: verifiedPhone, phoneVerified: true };
      updateDoc(userRef, { phone: verifiedPhone, phoneVerified: true }).catch(() => {});
    }
    syncPublicUserQuiet(fbUser.uid, userDoc);
    if (!userDoc.spaces || userDoc.spaces.length === 0) {
      needsProfileCompletion = true;
    }
  } else {
    isNewUser = true;
    needsProfileCompletion = true;
    const now = new Date().toISOString();
    userDoc = await persistUserAtomic({
      uid: fbUser.uid,
      fbUser,
      baseUserDoc: {
        id: fbUser.uid,
        email: fbUser.email && !isSyntheticPhoneEmail(fbUser.email) ? fbUser.email : "",
        name: fbUser.displayName || "Membre ProxyJob",
        phone: verifiedPhone,
        bio: "",
        avatar: "",
        city: "",
        lat: null,
        lng: null,
        geoSource: "unset",
        geoUpdatedAt: null,
        emailVerified: false,
        phoneVerified: true,
        spaces: [],
        createdAt: now,
      },
    });
  }

  await raceTimeout(
    set(ref(rtdb, `presence/${fbUser.uid}`), {
      online: true,
      lastSeen: serverTimestamp(),
    }),
    700
  );

  return {
    user: toMeUser(userDoc),
    token,
    spaces: userDoc.spaces || [],
    isNewUser,
    needsProfileCompletion,
  };
}

export async function logoutFirebase(): Promise<void> {
  invalidateUserSessionCache();
  if (auth.currentUser) {
    // Borne l'écriture RTDB à 700ms max pour ne jamais bloquer la déconnexion (offline/pare-feu)
    await raceTimeout(
      set(ref(rtdb, `presence/${auth.currentUser.uid}`), {
        online: false,
        lastSeen: serverTimestamp(),
      }),
      700
    );
  }
  await signOut(auth);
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

    const rawData = userSnap.data() as UserDoc;
    const blocked = isUserRecordBlocked(rawData as unknown as Record<string, unknown>);
    if (blocked.blocked) {
      await logoutFirebase().catch(() => {});
      throw new Error(blocked.reason);
    }

    let user = await ensureProxyjobIdAtomic(currentUser.uid, rawData);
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
    if (
      currentUser.phoneNumber &&
      (!user.phoneVerified || user.phone !== currentUser.phoneNumber)
    ) {
      user = {
        ...user,
        phone: currentUser.phoneNumber,
        phoneVerified: true,
      };
      updateDoc(doc(firestore, "users", currentUser.uid), {
        phone: currentUser.phoneNumber,
        phoneVerified: true,
      }).catch(() => {});
    }
    syncPublicUserQuiet(currentUser.uid, user);
    cachedUserDoc = { uid: currentUser.uid, doc: user, ts: Date.now() };

    const emailPending = isEmailVerificationPending(currentUser);
    const isArtisan = Boolean(user.spaces?.includes("artisan"));
    const [artSnap, counts, tokenResult] = await Promise.all([
      isArtisan && !emailPending
        ? getDoc(doc(firestore, "artisanProfiles", currentUser.uid))
        : Promise.resolve(null),
      emailPending
        ? Promise.resolve(null)
        : Promise.all([
            getDocs(query(collection(firestore, "notifications"), where("userId", "==", currentUser.uid), where("read", "==", false))),
            getDocs(query(collection(firestore, "messages"), where("receiverId", "==", currentUser.uid), where("read", "==", false))),
            getDocs(query(collection(firestore, "favorites"), where("userId", "==", currentUser.uid))),
          ]).catch(() => null),
      currentUser.getIdTokenResult().catch(() => null),
    ]);

    const tokenRole = tokenResult?.claims?.adminRole;
    const isAdmin = Boolean(
      tokenResult?.claims?.admin === true &&
        typeof tokenRole === "string" &&
        (ADMIN_ROLES as readonly string[]).includes(tokenRole as AdminRole)
    );

    let artisanProfile: MeArtisan | null = null;
    if (artSnap && artSnap.exists()) {
      const data = artSnap.data() as ArtisanProfileDoc;
      if (Boolean(data.emailVerified) !== Boolean(user.emailVerified)) {
        updateDoc(doc(firestore, "artisanProfiles", currentUser.uid), {
          emailVerified: Boolean(user.emailVerified),
        }).catch(() => {});
      }
      artisanProfile = {
        id: data.id,
        userId: data.userId,
        proxyjob_id: isValidProxyjobId(data.proxyjob_id) ? data.proxyjob_id : user.proxyjob_id,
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
    } else if (isArtisan && !emailPending) {
      const draft = consumePendingArtisanDraft(currentUser.uid);
      const nowIso = new Date().toISOString();
      const autoProfile: ArtisanProfileDoc = {
        id: currentUser.uid,
        userId: currentUser.uid,
        proxyjob_id: user.proxyjob_id,
        name: user.name,
        avatar: user.avatar,
        city: user.city,
        lat: typeof user.lat === "number" ? roundPublicCoord(user.lat) : null,
        lng: typeof user.lng === "number" ? roundPublicCoord(user.lng) : null,
        emailVerified: Boolean(user.emailVerified),
        activity: draft?.activity || "Bricolage",
        entityType: draft?.entityType || "particulier",
        companyName: draft?.companyName || "",
        description: "",
        skills: [],
        availability: { days: ["Lun", "Mar", "Mer", "Jeu", "Ven"], hours: "9h - 18h" },
        views: 0,
        completedJobs: 0,
        createdAt: nowIso,
      };
      await setDoc(doc(firestore, "artisanProfiles", currentUser.uid), autoProfile, { merge: true }).catch(() => {});
      artisanProfile = {
        id: autoProfile.id,
        userId: autoProfile.userId,
        proxyjob_id: user.proxyjob_id,
        activity: autoProfile.activity,
        entityType: autoProfile.entityType,
        companyName: autoProfile.companyName,
        description: autoProfile.description,
        skills: autoProfile.skills,
        availability: autoProfile.availability,
        views: 0,
        completedJobs: 0,
        createdAt: autoProfile.createdAt,
      };
    }

    return {
      user: toMeUser(user),
      spaces: user.spaces || ["client"],
      artisanProfile,
      counts: {
        notifications: counts ? counts[0].size : 0,
        messages: counts ? counts[1].size : 0,
        favorites: counts ? counts[2].size : 0,
      },
      isAdmin,
      emailVerificationRequired: isEmailVerificationPending(currentUser),
    };
  })().finally(() => {
    inFlightMe = null;
  });

  return inFlightMe;
}
