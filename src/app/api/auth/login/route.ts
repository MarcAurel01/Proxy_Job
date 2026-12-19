import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createSession, publicUser } from "@/lib/auth";
import { getUserSpaces } from "@/lib/spaces";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import { looksLikeProxyjobId } from "@/lib/proxyjob-id";

const WINDOW_15_MIN_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`login:ip:${ip}`, 20, WINDOW_15_MIN_MS);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      ipLimit.retryAfterSeconds,
      "Trop de tentatives de connexion depuis cette adresse IP. Réessayez dans quelques minutes."
    );
  }

  const body = await req.json().catch(() => ({}));
  const { email, contact, password } = body ?? {};
  const identifier = String(contact ?? email ?? "").toLowerCase().trim();
  if (!identifier || !password) {
    return Response.json({ error: "Identifiant et mot de passe requis." }, { status: 400 });
  }
  if (looksLikeProxyjobId(identifier)) {
    return Response.json(
      { error: "L'identifiant public ProxyJob (PJ-XXXXXXXX) ne peut pas être utilisé pour se connecter." },
      { status: 400 }
    );
  }

  const acctLimit = checkRateLimit(`login:acct:${ip}:${identifier}`, 5, WINDOW_15_MIN_MS);
  if (!acctLimit.allowed) {
    return rateLimitResponse(
      acctLimit.retryAfterSeconds,
      "Trop de tentatives échouées sur ce compte. Veuillez patienter avant de réessayer."
    );
  }

  const user = (
    await db.select().from(users).where(eq(users.email, identifier)).limit(1)
  )[0];
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash))) {
    return Response.json({ error: "Identifiant ou mot de passe incorrect." }, { status: 401 });
  }
  const token = await createSession(user.id);
  const spaces = await getUserSpaces(user.id);
  return Response.json({ user: publicUser(user), token, spaces });
}
