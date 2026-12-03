export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

/**
 * Vérifie si une session enregistrée en base est expirée (via `expiresAt` ou `createdAt`).
 */
export function isSessionExpired(
  session: { createdAt: Date; expiresAt?: Date | null },
  nowMs = Date.now()
): boolean {
  if (session.expiresAt) {
    return session.expiresAt.getTime() <= nowMs;
  }
  return session.createdAt.getTime() + SESSION_TTL_MS <= nowMs;
}
