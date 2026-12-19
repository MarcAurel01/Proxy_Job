"use client";

import { auth, getFirebaseAppCheckToken } from "@/lib/firebase";
import type { AdminPermission, AdminRole, AdminSecurityErrorCode } from "@/lib/admin-security";

/**
 * Jeton de preuve MFA serveur conservé STRICTEMENT en mémoire JS (jamais dans localStorage ni URL).
 */
let memoryMfaSessionToken: string | null = null;
let memoryMfaExpiresAtSec: number | null = null;

export function getAdminMfaSessionToken(): string | null {
  if (!memoryMfaSessionToken) return null;
  if (memoryMfaExpiresAtSec && Math.floor(Date.now() / 1000) >= memoryMfaExpiresAtSec) {
    memoryMfaSessionToken = null;
    memoryMfaExpiresAtSec = null;
    return null;
  }
  return memoryMfaSessionToken;
}

export function setAdminMfaSessionToken(token: string, expiresAtSec?: number): void {
  memoryMfaSessionToken = token.trim() || null;
  memoryMfaExpiresAtSec = typeof expiresAtSec === "number" ? expiresAtSec : null;
  try {
    window.localStorage.removeItem("pj_admin_mfa");
  } catch {
    // ignoré
  }
}

export function clearAdminMfaSessionToken(): void {
  memoryMfaSessionToken = null;
  memoryMfaExpiresAtSec = null;
}

export function getAdminApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_ADMIN_API_BASE_URL?.trim() ?? "";
  return configured.replace(/\/+$/, "");
}

export class AdminApiClientError extends Error {
  readonly code: AdminSecurityErrorCode | string;
  readonly status: number;

  constructor(code: AdminSecurityErrorCode | string, message: string, status: number) {
    super(message);
    this.name = "AdminApiClientError";
    this.code = code;
    this.status = status;
  }
}

export interface AdminSessionProfile {
  uid: string;
  email: string;
  proxyjobId: string | null;
  role: AdminRole;
  permissions: AdminPermission[];
  claimsVersion: number;
  authTimeSec: number;
  sessionExpiresAtSec: number;
  mfaFactor: string | null;
  serverTotpEnrolled: boolean;
  appCheckVerified: boolean;
}

export async function adminFetch<T>(
  path: string,
  options: RequestInit & { forceRefreshIdToken?: boolean } = {}
): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new AdminApiClientError(
      "UNAUTHENTICATED",
      "Veuillez vous connecter avec votre compte administrateur Firebase.",
      401
    );
  }

  const idToken = await currentUser.getIdToken(Boolean(options.forceRefreshIdToken));
  const appCheckToken = await getFirebaseAppCheckToken();
  const mfaToken = getAdminMfaSessionToken();

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${idToken}`);
  if (mfaToken) {
    headers.set("X-Admin-Mfa-Session", mfaToken);
  }
  if (appCheckToken) {
    headers.set("X-Firebase-AppCheck", appCheckToken);
  }
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const url = `${getAdminApiBaseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new AdminApiClientError(
      "NETWORK_ERROR",
      "Serveur d'administration injoignable. Vérifiez votre connexion ou l'URL backend (NEXT_PUBLIC_ADMIN_API_BASE_URL).",
      0
    );
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const isHtmlRewrite =
      contentType.includes("text/html") &&
      (res.status === 200 || res.status === 404 || res.status === 405);
    if (res.status === 404 || isHtmlRewrite) {
      throw new AdminApiClientError(
        "BACKEND_UNAVAILABLE",
        "Les routes API serveur Admin (/api/admin/*) ne sont pas encore hébergées pour ce domaine statique. Déployez le backend Next.js (ex. Vercel) et configurez NEXT_PUBLIC_ADMIN_API_BASE_URL, ou utilisez l'instance serveur locale.",
        res.status
      );
    }
    throw new AdminApiClientError(
      "INVALID_RESPONSE",
      `Réponse serveur inattendue (HTTP ${res.status}).`,
      res.status
    );
  }

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof data.code === "string" ? data.code : "API_ERROR";
    const message =
      typeof data.error === "string" ? data.error : `Erreur serveur (HTTP ${res.status}).`;
    if (code === "MFA_REQUIRED" || code === "TOKEN_REVOKED") {
      clearAdminMfaSessionToken();
    }
    throw new AdminApiClientError(code, message, res.status);
  }

  return data as T;
}

export function formatMoneyAmount(amount: number, currency = "XOF"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === "XOF") {
    return `${Math.round(safe).toLocaleString("fr-FR")} FCFA`;
  }
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function sanitizeAdminDisplayText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, " ").trim();
}
