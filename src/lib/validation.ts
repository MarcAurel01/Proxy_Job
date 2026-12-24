import { looksLikeProxyjobId } from "./proxyjob-id";

/**
 * Types MIME autorisés pour les documents partagés en messagerie (jamais HTML/SVG/JS).
 */
export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export const ALLOWED_DOCUMENT_ACCEPT =
  ".pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,application/pdf,text/plain,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const MAX_DOCUMENT_RAW_BYTES = 500 * 1024; // 500 Ko max (Firestore doc limit = 1 Mo)
export const MAX_DOCUMENT_DATA_URL_LEN = 740_000;

export function safeDocumentDataUrl(raw: unknown, mimeType?: string): string {
  if (typeof raw !== "string") return "";
  const val = raw.trim();
  if (!val || val.length > MAX_DOCUMENT_DATA_URL_LEN) return "";
  const m = val.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return "";
  const detectedMime = m[1].toLowerCase();
  if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(detectedMime)) return "";
  if (mimeType && detectedMime !== mimeType.toLowerCase()) return "";
  return val;
}

export function safeDownloadFilename(raw: unknown, fallback = "document"): string {
  const cleaned = sanitizeText(raw, 160)
    .replace(/[\/\\<>:"|?*]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 160);
  if (!cleaned || /^[._\s-]+$/.test(cleaned)) return fallback;
  return cleaned;
}

export function validateDocumentAttachment(input: unknown):
  | { ok: true; value: { name: string; mimeType: string; size: number; dataUrl: string } }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Document invalide." };
  }
  const obj = input as Record<string, unknown>;
  const name = safeDownloadFilename(obj.name, "");
  const mimeType = typeof obj.mimeType === "string" ? obj.mimeType.trim().toLowerCase() : "";
  const size = typeof obj.size === "number" ? Math.round(obj.size) : Number(obj.size);
  if (!name) return { ok: false, error: "Nom de document invalide." };
  if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return {
      ok: false,
      error: "Format de document non supporté. Formats acceptés : PDF, TXT, CSV, DOC, DOCX, XLS, XLSX.",
    };
  }
  if (!Number.isFinite(size) || size <= 0 || size > MAX_DOCUMENT_RAW_BYTES) {
    return {
      ok: false,
      error: "Le document est trop volumineux (taille maximale : 500 Ko).",
    };
  }
  const dataUrl = safeDocumentDataUrl(obj.dataUrl, mimeType);
  if (!dataUrl) {
    return { ok: false, error: "Contenu du document invalide ou corrompu." };
  }
  return { ok: true, value: { name, mimeType, size, dataUrl } };
}

export function safeMapsUrl(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return "";
  if (lat === 0 && lng === 0) return "";
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat.toFixed(6)},${lng.toFixed(6)}`)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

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
 * Convertit un numéro déjà validé par `validatePhone` en format international E.164
 * requis par Firebase Phone Auth (ex. 0645789012 -> +33645789012).
 */
export function toE164Phone(normalizedPhone: string): string {
  const cleaned = String(normalizedPhone ?? "").trim().replace(/[\s.\-()]/g, "");
  if (cleaned.startsWith("00")) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith("0")) return `+33${cleaned.slice(1)}`;
  return cleaned;
}

/**
 * Convertit un numéro validé en adresse email technique canonique pour Firebase Auth
 * (ex. 0645789012 et +33645789012 donnent exactement la même adresse).
 */
export function phoneToAuthEmail(normalizedPhone: string): string {
  const e164 = toE164Phone(normalizedPhone);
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
    return { ok: false, error: "Format d'adresse email invalide (ex. nom@exemple.com)." };
  }
  return { ok: true, value };
}

/**
 * Valide et normalise un numéro de téléphone (international E.164 ou format local 10 chiffres)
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

  // Vérification format local 10 chiffres (0…) ou international E.164 (+indicatif…)
  let subscriberDigits = "";
  if (cleaned.startsWith("0")) {
    if (!FR_NATIONAL_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro local invalide : 10 chiffres requis (ou format international +indicatif, ex. +229 01 97 00 00 00).",
      };
    }
    subscriberDigits = cleaned.slice(2);
  } else if (cleaned.startsWith("+33")) {
    if (!FR_INTL_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro +33 invalide : 9 chiffres après +33 requis.",
      };
    }
    subscriberDigits = cleaned.slice(4);
  } else if (cleaned.startsWith("+")) {
    if (!E164_RE.test(cleaned)) {
      return {
        ok: false,
        error: "Numéro international invalide (format attendu : +indicatif et 8 à 15 chiffres, ex. +229 01 97 00 00 00).",
      };
    }
    subscriberDigits = cleaned.slice(-8);
  } else {
    return {
      ok: false,
      error: "Numéro invalide : commencez par +indicatif (ex. +229…, +225…, +33…) ou par 0.",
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
 * Valide un mot de passe utilisateur (8 à 128 caractères).
 */
export function validatePassword(raw: unknown): ValidationResult {
  const pwd = typeof raw === "string" ? raw : "";
  if (pwd.length < 8) {
    return { ok: false, error: "Le mot de passe doit contenir au moins 8 caractères." };
  }
  if (pwd.length > 128) {
    return { ok: false, error: "Le mot de passe ne doit pas dépasser 128 caractères." };
  }
  return { ok: true, value: pwd };
}

/**
 * Valide un champ combiné "Email ou numéro de téléphone".
 */
export function validateContact(raw: string): ContactValidationResult {
  const input = String(raw ?? "").trim();
  if (!input) {
    return { ok: false, error: "Veuillez saisir votre email ou votre numéro de téléphone." };
  }

  if (looksLikeProxyjobId(input)) {
    return {
      ok: false,
      error:
        "L'identifiant public ProxyJob (PJ-XXXXXXXX) sert uniquement à vous identifier et ne permet pas de vous connecter.",
    };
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
      error: "Saisissez un email valide (ex. nom@exemple.com) ou un numéro de téléphone valide (ex. +229 01 97 00 00 00).",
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

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  // Rejeter toute représentation octale/non canonique (ex. 0177.0.0.1)
  if (parts.some((p) => p === "" || !/^\d+$/.test(p) || (p.length > 1 && p.startsWith("0")))) {
    return true;
  }
  const nums = parts.map(Number);
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost") ||
    host.endsWith(".localdomain") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // Bloquer les adresses IP encodées en entier ou hexadécimal (ex. 2130706433, 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
  // Bloquer les plages IPv4 privées/loopback/link-local/octales
  if (/^\d+(\.\d+){1,3}$/.test(host)) {
    if (!host.includes(".") || host.split(".").length !== 4) return true;
    return isBlockedIpv4(host);
  }
  // Bloquer IPv6 loopback, unspecified, link-local (fe80::), ULA (fc00::/7) et IPv4-mapped (::ffff:)
  if (host.includes(":")) {
    if (
      host === "::" ||
      host === "::1" ||
      host === "0:0:0:0:0:0:0:0" ||
      host === "0:0:0:0:0:0:0:1" ||
      /^fe[89ab][0-9a-f]?:/i.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      host.startsWith("::ffff:")
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Nettoie un chemin de navigation interne (notifications, redirections).
 * Refuse tout schéma externe (`https:`, `javascript:`, etc.), protocol-relative (`//`)
 * ou backslash (`/\`), et retourne `fallback` en cas de valeur invalide.
 */
export function sanitizeInternalPath(raw: unknown, fallback = "/notifications"): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 300);
  if (cleaned === "/") return "/";
  if (!/^\/[^/\\][^\s]*$/.test(cleaned)) return fallback;
  return cleaned;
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

const BLOCKED_TYPES_HINT = new Set([
  "images.pexels.com",
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (BLOCKED_TYPES_HINT.has(host)) return true;
  if (host.endsWith(".googleusercontent.com")) return true;
  return false;
}

/**
 * Valide une URL d'image (avatar, photo de message, offre ou portfolio).
 * Autorise uniquement : chaîne vide, chemin local `/images/...`, URL `https://`
 * sur les domaines autorisés par la CSP (images.pexels.com, *.googleusercontent.com,
 * firebasestorage.googleapis.com, storage.googleapis.com), ou image raster
 * compressée `data:image/(jpeg|png|webp|gif);base64,...` (<= 350 000 car.).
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

  // 3. URL HTTPS externe stricte alignée sur la CSP img-src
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
    if (parsed.username || parsed.password || isBlockedHostname(parsed.hostname) || !isAllowedImageHost(parsed.hostname)) {
      return { ok: false, error: "Hôte d'URL d'image non autorisé." };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, error: "Format d'URL d'image invalide." };
  }
}

/**
 * Retourne une URL d'image sûre pour le rendu HTML (`<img>`), ou chaîne vide
 * si l'URL est absente, malformée ou non autorisée.
 */
export function safeImageSrc(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const check = validateImageUrl(trimmed);
  return check.ok ? check.value : "";
}
