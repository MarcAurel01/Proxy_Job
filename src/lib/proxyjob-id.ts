export const PROXYJOB_ID_RE = /^PJ-\d{8}$/;
export const PROXYJOB_ID_DIGITS_RE = /^\d{8}$/;

/**
 * Formate un entier ou une chaîne de 8 chiffres en identifiant officiel `PJ-XXXXXXXX`
 * en préservant impérativement les zéros initiaux.
 */
export function formatProxyjobId(rawDigits: number | string): string {
  const digits =
    typeof rawDigits === "number"
      ? Math.trunc(Math.abs(rawDigits)).toString().padStart(8, "0")
      : String(rawDigits).replace(/\D/g, "").padStart(8, "0");

  if (!PROXYJOB_ID_DIGITS_RE.test(digits)) {
    throw new Error("L'identifiant numérique ProxyJob doit comporter exactement 8 chiffres.");
  }
  return `PJ-${digits}`;
}

/**
 * Vérifie si une valeur correspond exactement au format public `PJ-XXXXXXXX`.
 */
export function isValidProxyjobId(value: unknown): value is string {
  return typeof value === "string" && PROXYJOB_ID_RE.test(value.trim());
}

/**
 * Normalise une recherche utilisateur/admin (`48291736`, `pj-48291736`, `PJ48291736`, `PJ - 4829 1736`)
 * vers la forme canonique `PJ-XXXXXXXX` si possible.
 */
export function normalizeProxyjobIdSearch(raw: string): string | null {
  const cleaned = String(raw ?? "").trim().toUpperCase();
  if (PROXYJOB_ID_RE.test(cleaned)) return cleaned;
  const withoutPrefix = cleaned.replace(/^PJ\s*[-–—]?\s*/, "");
  if (!/^[\d\s]+$/.test(withoutPrefix)) return null;
  const digitsOnly = withoutPrefix.replace(/\s+/g, "");
  if (PROXYJOB_ID_DIGITS_RE.test(digitsOnly)) {
    return `PJ-${digitsOnly}`;
  }
  return null;
}

/**
 * Indique si la requête vise une recherche par identifiant ProxyJob
 * (exacte `PJ-XXXXXXXX`, 8 chiffres, ou préfixe `PJ-XXXX`).
 */
export function isProxyjobIdSearchQuery(raw: string): boolean {
  const cleaned = String(raw ?? "").trim();
  if (!cleaned) return false;
  if (normalizeProxyjobIdSearch(cleaned) !== null) return true;
  return /^pj\s*[-–—]?\s*\d[\d\s]{1,9}$/i.test(cleaned);
}

/**
 * Indique si l'utilisateur a saisi un identifiant public `PJ-XXXXXXXX`
 * dans un champ de connexion ou de réinitialisation (interdit par sécurité).
 */
export function looksLikeProxyjobId(raw: string): boolean {
  const trimmed = String(raw ?? "").trim().toUpperCase();
  return /^PJ[-\s]?\d{8}$/.test(trimmed);
}

/**
 * Génère aléatoirement un identifiant cryptographiquement sûr à 8 chiffres (`PJ-00000000`..`PJ-99999999`)
 * avec rejet uniforme pour éviter tout biais modulo.
 * Fonctionne côté serveur Node (`globalThis.crypto` / CSPRNG) sans jamais dépendre d'une saisie utilisateur.
 */
export function generateCandidateProxyjobId(): string {
  const MAX = 100_000_000;
  const LIMIT = Math.floor(0x1_0000_0000 / MAX) * MAX;
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0];
    if (val < LIMIT) {
      return formatProxyjobId(val % MAX);
    }
  }
}
