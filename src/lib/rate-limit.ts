import type { NextRequest } from "next/server";

type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 5000;

/**
 * Extrait l'adresse IP client depuis les en-têtes proxy standards.
 */
export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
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
  message = "Trop de tentatives. Veuillez patienter avant de réessayer."
): Response {
  return Response.json(
    { error: message, retryAfterSeconds },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}
