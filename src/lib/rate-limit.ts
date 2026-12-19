import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 5000;

const IP_RE = /^[0-9a-fA-F:.]{3,45}$/;

/**
 * Extrait l'adresse IP client depuis les en-têtes proxy fiables (edge CDN / reverse proxy).
 * Ne retient que les adresses syntaxiquement valides afin d'éviter l'empoisonnement de clé.
 */
export function getClientIp(req: NextRequest): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp && IP_RE.test(cfIp)) return cfIp;
  const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp && IP_RE.test(vercelIp)) return vercelIp;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && IP_RE.test(realIp)) return realIp;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const entries = xff.split(",").map((s) => s.trim()).filter((s) => IP_RE.test(s));
    const rightmost = entries[entries.length - 1];
    if (rightmost) return rightmost;
  }
  return "unknown";
}

/**
 * Rate limiter à fenêtre glissante en mémoire.
 * Limite à `maxAttempts` requêtes sur `windowMs` millisecondes pour une clé donnée.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (buckets.size > MAX_BUCKETS) {
    for (const [k, timestamps] of buckets) {
      if (!timestamps.some((t) => t > cutoff)) {
        buckets.delete(k);
      }
    }
  }

  const recent = (buckets.get(key) ?? []).filter((t) => t > cutoff);
  if (recent.length >= maxAttempts) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  buckets.set(key, recent);
  return { allowed: true, remaining: Math.max(0, maxAttempts - recent.length) };
}

/**
 * Réinitialise un compteur (utile pour tests ou après succès si souhaité).
 */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

/**
 * Construit une réponse HTTP 429 standard avec en-tête Retry-After.
 */
export function rateLimitResponse(
  retryAfterSeconds: number,
  message = "Trop de tentatives. Veuillez patienter avant de réessayer.",
  extraHeaders: Record<string, string> = {}
): Response {
  return Response.json(
    { error: message, code: "RATE_LIMITED", retryAfterSeconds },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
    }
  );
}

/**
 * Rate limiter distribué via transaction Firestore (collection `adminRateLimits`
 * fermée côté client) afin de garantir un compteur unique entre toutes les
 * instances serverless Vercel. Se rabat sur `checkRateLimit` hors Firestore complet.
 */
export async function checkDistributedRateLimit(
  db: { collection?: (name: string) => unknown; runTransaction?: <T>(fn: (tx: unknown) => Promise<T>) => Promise<T> } | null | undefined,
  key: string,
  maxAttempts: number,
  windowMs: number
): Promise<RateLimitResult> {
  if (!db || typeof db.collection !== "function" || typeof db.runTransaction !== "function") {
    return checkRateLimit(key, maxAttempts, windowMs);
  }

  const docId = createHash("sha256").update(key).digest("hex").slice(0, 48);
  const col = db.collection("adminRateLimits") as { doc: (id: string) => unknown };
  const ref = col.doc(docId);
  const now = Date.now();
  const cutoff = now - windowMs;

  try {
    return await db.runTransaction(async (txRaw: unknown) => {
      const tx = txRaw as {
        get: (r: unknown) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
        set: (r: unknown, data: Record<string, unknown>) => void;
      };
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data() as { hits?: unknown }) : null;
      const hits = Array.isArray(existing?.hits)
        ? (existing!.hits as unknown[])
            .filter((t): t is number => typeof t === "number" && Number.isFinite(t) && t > cutoff)
            .slice(-Math.max(maxAttempts * 2, 50))
        : [];

      if (hits.length >= maxAttempts) {
        const oldest = hits[0] ?? now;
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        return { allowed: false, retryAfterSeconds } satisfies RateLimitResult;
      }

      hits.push(now);
      tx.set(ref, {
        keyHash: docId,
        hits,
        expiresAtMs: now + windowMs,
        updatedAtIso: new Date(now).toISOString(),
      });
      return {
        allowed: true,
        remaining: Math.max(0, maxAttempts - hits.length),
      } satisfies RateLimitResult;
    });
  } catch {
    return checkRateLimit(key, maxAttempts, windowMs);
  }
}
