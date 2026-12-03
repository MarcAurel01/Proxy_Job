/**
 * Utilitaires de validation partagés (frontend & backend).
 */

export type ValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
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
 * Valide et normalise une adresse email.
 */
export function validateEmail(raw: string): ValidationResult {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) {
    return { ok: false, error: "L'adresse email est requise." };
  }
  if (value.length > 254 || !EMAIL_RE.test(value)) {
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
