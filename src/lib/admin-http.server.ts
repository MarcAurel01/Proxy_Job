import type { NextRequest } from "next/server";
import {
  extractBearerToken,
  mapAdminSecurityErrorToHttp,
  verifyAdminRequest,
  type VerifiedAdminContext,
} from "./admin-auth.server";
import { extractMfaSessionTokenFromHeaders } from "./admin-mfa.server";
import { AdminSecurityError, type AdminPermission } from "./admin-security";
import { adminDb } from "./firebase-admin";
import {
  checkDistributedRateLimit,
  getClientIp,
  rateLimitResponse,
} from "./rate-limit";

if (typeof window !== "undefined") {
  throw new Error("admin-http.server ne doit jamais être importé côté navigateur.");
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://proxyjob-2137d.web.app",
  "https://proxyjob-2137d.firebaseapp.com",
  "https://proxyjob.vercel.app",
];

export function getAllowedAdminOrigins(): Set<string> {
  const configured = (process.env.ADMIN_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const origins = new Set<string>([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    origins.add(vercelUrl.startsWith("https://") ? vercelUrl : `https://${vercelUrl}`);
  }
  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
  }
  return origins;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Vérifie l'en-tête `Origin` (et en l'absence d'Origin sur une requête mutante,
 * `Referer` + `Sec-Fetch-Site`) contre la liste blanche afin de bloquer le CSRF inter-domaines.
 */
export function assertAllowedAdminOrigin(req: Pick<NextRequest, "headers" | "method">): string | null {
  const allowed = getAllowedAdminOrigins();
  const origin = req.headers.get("origin")?.trim() || null;
  if (origin) {
    if (!allowed.has(origin)) {
      throw new AdminSecurityError(
        "FORBIDDEN_ORIGIN",
        "Origine HTTP non autorisée pour l'API d'administration.",
        403
      );
    }
    return origin;
  }

  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    throw new AdminSecurityError(
      "FORBIDDEN_ORIGIN",
      "Requête cross-site bloquée (Sec-Fetch-Site).",
      403
    );
  }

  if (MUTATING_METHODS.has((req.method ?? "GET").toUpperCase())) {
    const referer = req.headers.get("referer")?.trim();
    if (referer) {
      try {
        const refOrigin = new URL(referer).origin;
        if (!allowed.has(refOrigin)) {
          throw new AdminSecurityError(
            "FORBIDDEN_ORIGIN",
            "Origine Referer non autorisée pour cette mutation.",
            403
          );
        }
        return refOrigin;
      } catch (err) {
        if (err instanceof AdminSecurityError) throw err;
        throw new AdminSecurityError("FORBIDDEN_ORIGIN", "En-tête Referer invalide.", 403);
      }
    }
  }

  return null;
}

export function buildAdminCorsHeaders(
  req: Pick<NextRequest, "headers">
): Record<string, string> {
  const origin = req.headers.get("origin")?.trim();
  const base: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (origin && getAllowedAdminOrigins().has(origin)) {
    base["Access-Control-Allow-Origin"] = origin;
    base["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS";
    base["Access-Control-Allow-Headers"] =
      "Authorization, Content-Type, X-Firebase-AppCheck, X-Admin-Mfa-Session";
    base["Access-Control-Max-Age"] = "600";
  }
  return base;
}

export function handleAdminPreflight(req: Pick<NextRequest, "headers" | "method">): Response {
  const origin = req.headers.get("origin")?.trim();
  if (origin && !getAllowedAdminOrigins().has(origin)) {
    return Response.json(
      { error: "Origine HTTP non autorisée.", code: "FORBIDDEN_ORIGIN" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }
  return new Response(null, {
    status: 204,
    headers: buildAdminCorsHeaders(req),
  });
}

export interface AdminRouteGuardOptions {
  rateKey: string;
  maxAttempts?: number;
  windowMs?: number;
  permission?: AdminPermission;
  requireMfa?: boolean;
  requireRecentAuth?: boolean;
  distributedRateLimit?: boolean;
  consumeAppCheck?: boolean;
}

/**
 * Enveloppe standardisée et fail-closed pour les routes API ProxyJob Admin :
 * contrôle Origin/CORS (y compris sur HTTP 429), rate-limiting distribué Firestore
 * sur les opérations critiques, vérification JWT + App Check + MFA + RBAC,
 * et sérialisation d'erreur sans fuite interne.
 */
export async function withAdminRoute(
  req: NextRequest,
  options: AdminRouteGuardOptions,
  handler: (ctx: {
    admin: VerifiedAdminContext;
    ip: string;
    corsHeaders: Record<string, string>;
  }) => Promise<Response | Record<string, unknown>>
): Promise<Response> {
  const corsHeaders = buildAdminCorsHeaders(req);
  const ip = getClientIp(req);

  try {
    assertAllowedAdminOrigin(req);

    const rate = options.distributedRateLimit
      ? await checkDistributedRateLimit(
          adminDb,
          `admin:${options.rateKey}:${ip}`,
          options.maxAttempts ?? 30,
          options.windowMs ?? 60_000
        )
      : await checkDistributedRateLimit(
          null,
          `admin:${options.rateKey}:${ip}`,
          options.maxAttempts ?? 30,
          options.windowMs ?? 60_000
        );

    if (!rate.allowed) {
      return rateLimitResponse(
        rate.retryAfterSeconds,
        "Trop de tentatives. Veuillez patienter avant de réessayer.",
        corsHeaders
      );
    }

    const token = extractBearerToken(req);
    if (!token) {
      throw new AdminSecurityError(
        "UNAUTHENTICATED",
        "Authentification administrateur requise.",
        401
      );
    }

    const admin = await verifyAdminRequest(token, {
      permission: options.permission,
      requireMfa: options.requireMfa,
      requireRecentAuth: options.requireRecentAuth,
      mfaSessionToken: extractMfaSessionTokenFromHeaders(req.headers),
      appCheckToken: req.headers.get("x-firebase-appcheck"),
      consumeAppCheck: options.consumeAppCheck,
      ipAddress: ip,
    });

    const result = await handler({ admin, ip, corsHeaders });
    if (result instanceof Response) {
      for (const [k, v] of Object.entries(corsHeaders)) {
        if (!result.headers.has(k)) result.headers.set(k, v);
      }
      return result;
    }

    return Response.json(result, { headers: corsHeaders });
  } catch (err) {
    return mapAdminSecurityErrorToHttp(err, corsHeaders);
  }
}
