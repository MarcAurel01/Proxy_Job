/**
 * Utilitaires de validation partagés (frontend & backend).
 */

export type ValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

export type ContactValidationResult =
  | { ok: true; kind: "email"; value: string }
  | { ok: true; kind: "phone"; value: string; authEmail: string }
  | { ok: false; error: string };

const SYNTHETIC_PHONE_DOMAIN = "@phone.proxijob.app";
const EMAIL_RE = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/;
const FR_NATIONAL_RE = /^0[1-9]\d{8}$/;
const FR_INTL_RE = /^\+33[1-9]\d{8}$/;
const E164_RE = /^\+[1-9]\d{7,14}$/;

const OBVIOUS_FAKE_SEQUENCES = new Set([
  "12345678",
  "23456789",
  "01234567",
  "87654321",
  "98765432",
  "76543210",
  "11223344",
  "00112233",
]);

/**
 * Indique si une adresse email Firebase interne correspond à un compte créé par téléphone.
 */
export function isSyntheticPhoneEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(SYNTHETIC_PHONE_DOMAIN));
}

/**
 * Convertit un numéro validé en adresse email technique canonique pour Firebase Auth
 * (ex. 0645789012 et +33645789012 donnent exactement la même adresse).
 */
export function phoneToAuthEmail(normalizedPhone: string): string {
  const e164 = normalizedPhone.startsWith("0")
    ? `+33${normalizedPhone.slice(1)}`
    : normalizedPhone;
  const digits = e164.replace(/[^\d]/g, "");
  return `${digits}${SYNTHETIC_PHONE_DOMAIN}`;
}

/**
 * Valide et normalise une adresse email.
 */
export function validateEmail(raw: string): ValidationResult {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) {
    return { ok: false, error: "L'adresse email est requise." };
  }
  if (value.length > 254 || !EMAIL_RE.test(value) || value.endsWith(SYNTHETIC_PHONE_DOMAIN)) {
    return { ok: false, error: "Format d'adresse email invalide (ex. nom@domaine.fr)." };
  }
  return { ok: true, value };
}

/**
 * Valide et normalise un numéro de téléphone (France ou international E.164)
 * en rejetant les formats invalides et numéros manifestement factices.
 */
export function validatePhone(raw: string): ValidationResult {
  const input = String(raw ?? "").trim();
  if (!input) {
    return { ok: false, error: "Le numéro de téléphone est obligatoire." };
  }

  // Autoriser uniquement chiffres, espaces, points, tirets, parenthèses et '+' initial
  if (!/^[+\d\s.\-()]+$/.test(input)) {
    return {
      ok: false,
      error: "Le numéro de téléphone contient des caractères invalides.",
    };
  }

  let cleaned = input.replace(/[\s.\-()]/g, "");
  if (cleaned.startsWith("00")) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  // Vérification format français (+33 / 0[1-9]) ou international E.164
  let subscriberDigits = "";
  if (cleaned.startsWith("0")) {
    if (!FR_NATIONAL_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro français invalide : 10 chiffres requis (ex. 06 45 78 90 12).",
      };
    }
    subscriberDigits = cleaned.slice(2);
  } else if (cleaned.startsWith("+33")) {
    if (!FR_INTL_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro +33 invalide : 9 chiffres après +33 requis (ex. +33 6 45 78 90 12).",
      };
    }
    subscriberDigits = cleaned.slice(4);
  } else if (cleaned.startsWith("+")) {
    if (!E164_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro international invalide (format attendu : +indicatif et 8 à 15 chiffres).",
      };
    }
    subscriberDigits = cleaned.slice(-8);
  } else {
    return {
      ok: false,
      error: "Numéro invalide : commencez par 0 (France) ou +indicatif (ex. +33).",
    };
  }

  // Rejet des numéros factices évidents (chiffres identiques ou séquences triviales)
  if (/^(\d)\1+$/.test(subscriberDigits) || OBVIOUS_FAKE_SEQUENCES.has(subscriberDigits)) {
    return {
      ok: false,
      error: "Ce numéro semble fictif. Veuillez saisir un véritable numéro de téléphone.",
    };
  }

  return { ok: true, value: cleaned };
}

/**
 * Valide un champ combiné "Email ou numéro de téléphone".
 */
export function validateContact(raw: string): ContactValidationResult {
  const input = String(raw ?? "").trim();
  if (!input) {
    return { ok: false, error: "Veuillez saisir votre email ou votre numéro de téléphone." };
  }

  if (input.includes("@")) {
    const emailRes = validateEmail(input);
    if (!emailRes.ok) return emailRes;
    return { ok: true, kind: "email", value: emailRes.value };
  }

  // Si l'entrée contient des lettres sans '@', guider clairement l'utilisateur
  if (/[a-zA-Z]/.test(input)) {
    return {
      ok: false,
      error: "Saisissez un email valide (ex. nom@domaine.fr) ou un numéro de téléphone valide (ex. 06 45 78 90 12).",
    };
  }

  const phoneRes = validatePhone(input);
  if (!phoneRes.ok) return phoneRes;
  return {
    ok: true,
    kind: "phone",
    value: phoneRes.value,
    authEmail: phoneToAuthEmail(phoneRes.value),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_LOCAL_IMAGE_RE = /^\/images\/[a-zA-Z0-9_.\-/]+$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_EXTERNAL_URL_LEN = 500;
const MAX_DATA_URL_LEN = 350_000;

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "[::1]" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // Bloquer les plages IPv4 privées/loopback/link-local
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return true;
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

/**
 * Vérifie qu'une chaîne correspond à un UUID valide.
 */
export function isValidUuid(raw: unknown): raw is string {
  return typeof raw === "string" && UUID_RE.test(raw.trim());
}

/**
 * Nettoie un texte saisi par l'utilisateur (supprime caractères de contrôle
 * invisibles et tronque à `maxLen`) pour éviter les injections de contrôle.
 */
export function sanitizeText(raw: unknown, maxLen = 1000): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim()
    .slice(0, maxLen);
}

/**
 * Valide une URL d'image (avatar, photo de message, offre ou portfolio).
 * Autorise uniquement : chaîne vide, chemin local `/images/...`, URL `https://`
 * publique (<= 500 car.), ou image raster compressée `data:image/(jpeg|png|webp|gif);base64,...`
 * (<= 350 000 car.). Rejette SVG, `javascript:`, `http://` et hôtes internes.
 */
export function validateImageUrl(raw: unknown): ValidationResult {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, value: "" };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "URL d'image invalide." };
  }
  const value = raw.trim();
  if (!value) return { ok: true, value: "" };

  // 1. Chemin statique local autorisé (/images/...)
  if (value.startsWith("/images/")) {
    if (value.includes("..") || value.length > MAX_EXTERNAL_URL_LEN || !SAFE_LOCAL_IMAGE_RE.test(value)) {
      return { ok: false, error: "Chemin d'image local invalide." };
    }
    return { ok: true, value };
  }

  // 2. Data URL image raster sécurisée (SVG explicitement exclu pour prévenir le XSS)
  if (value.startsWith("data:")) {
    if (value.length > MAX_DATA_URL_LEN) {
      return {
        ok: false,
        error: "Image trop volumineuse (taille maximale dépassée après compression).",
      };
    }
    if (!SAFE_DATA_IMAGE_RE.test(value)) {
      return {
        ok: false,
        error: "Format d'image non supporté (uniquement JPEG, PNG, WebP ou GIF).",
      };
    }
    return { ok: true, value };
  }

  // 3. URL HTTPS externe stricte
  if (value.length > MAX_EXTERNAL_URL_LEN) {
    return {
      ok: false,
      error: `URL d'image trop longue (${MAX_EXTERNAL_URL_LEN} caractères maximum).`,
    };
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Seules les URL d'image sécurisées en https:// sont autorisées." };
    }
    if (parsed.username || parsed.password || isBlockedHostname(parsed.hostname)) {
      return { ok: false, error: "Hôte d'URL d'image non autorisé." };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, error: "Format d'URL d'image invalide." };
  }
}
