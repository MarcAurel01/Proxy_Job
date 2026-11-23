import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { sessions, users, type User } from "@/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

const COOKIE = "proxijob_session";

/**
 * Crée une session pour l'utilisateur et renvoie le jeton.
 * Le jeton est également déposé dans un cookie (secours) mais l'authentification
 * principale passe par l'en-tête Authorization, insensible au blocage des
 * cookies tiers dans les iframes d'aperçu.
 */
export async function createSession(userId: string): Promise<string> {
  const token = `${randomUUID()}${randomUUID()}`.replace(/-/g, "");
  await db.insert(sessions).values({ userId, token });
  try {
    const store = await cookies();
    store.set(COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  } catch {
    // Le cookie peut être indisponible (contexte sans réponse) : le jeton suffit.
  }
  return token;
}

/** Récupère le jeton depuis l'en-tête Authorization puis le cookie en secours. */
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
    await db.delete(sessions).where(eq(sessions.token, token)).catch(() => {});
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
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.token, token))
    .limit(1);
  return rows[0]?.user ?? null;
}

export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    name: u.name,
    bio: u.bio,
    avatar: u.avatar,
    city: u.city,
    lat: u.lat,
    lng: u.lng,
    emailVerified: u.emailVerified,
    phoneVerified: u.phoneVerified,
    createdAt: u.createdAt,
  };
}
