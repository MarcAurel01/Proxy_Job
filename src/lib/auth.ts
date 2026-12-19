import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { sessions, users, type User } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { createHash, randomUUID } from "crypto";
import { normalizeCurrency } from "./currency";

const COOKIE = "proxijob_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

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

/**
 * Crée une session pour l'utilisateur avec date d'expiration en base et renvoie le jeton.
 * Le jeton est également déposé dans un cookie HttpOnly (secours) mais
 * l'authentification principale passe par l'en-tête Authorization.
 */
export async function createSession(userId: string): Promise<string> {
  const token = `${randomUUID()}${randomUUID()}`.replace(/-/g, "");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ userId, token: tokenHash, expiresAt });
  try {
    const store = await cookies();
    store.set(COOKIE, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  } catch {
    // Le cookie peut être indisponible (contexte sans réponse) : le jeton suffit.
  }
  return token;
}

/** Récupère le jeton depuis l'en-tête Authorization puis le cookie Strict en secours. */
async function getToken(): Promise<string | null> {
  try {
    const h = await headers();
    const auth = h.get("authorization");
    if (auth && auth.toLowerCase().startsWith("bearer ")) {
      const token = auth.slice(7).trim();
      if (token) return token;
    }
  } catch {
    // headers indisponibles (hors requête) : on continue avec le cookie.
  }
  try {
    const store = await cookies();
    return store.get(COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const token = await getToken();
  if (token) {
    await db.delete(sessions).where(eq(sessions.token, hashSessionToken(token))).catch(() => {});
  }
  try {
    const store = await cookies();
    store.delete(COOKIE);
  } catch {
    // ignore
  }
}

export async function getSessionUser(): Promise<User | null> {
  const token = await getToken();
  if (!token) return null;
  const now = new Date();
  const rows = await db
    .select({
      user: users,
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.token, hashSessionToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  if (isSessionExpired({ createdAt: row.createdAt, expiresAt: row.expiresAt }, now.getTime())) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId)).catch(() => {});
    return null;
  }
  return row.user;
}

export function publicUser(u: User) {
  return {
    id: u.id,
    proxyjob_id: u.proxyjobId,
    email: u.email,
    phone: u.phone,
    name: u.name,
    bio: u.bio,
    avatar: u.avatar,
    city: u.city,
    lat: u.lat,
    lng: u.lng,
    currency: normalizeCurrency(u.currency),
    emailVerified: u.emailVerified,
    phoneVerified: u.phoneVerified,
    createdAt: u.createdAt,
  };
}
