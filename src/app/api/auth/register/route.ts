import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { createSession, publicUser } from "@/lib/auth";
import { activateSpace, activateArtisanSpace } from "@/lib/spaces";
import { insertUserWithUniqueProxyjobId } from "@/lib/proxyjob-id.server";
import { validateEmail, validatePassword, validatePhone, sanitizeText } from "@/lib/validation";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";
import type { Space } from "@/lib/types";

type SignupRole = "client" | "artisan" | "both";
const WINDOW_1_HOUR_MS = 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`register:ip:${ip}`, 5, WINDOW_1_HOUR_MS);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      ipLimit.retryAfterSeconds,
      "Trop de créations de compte depuis cette adresse IP. Réessayez plus tard."
    );
  }

  const body = await req.json().catch(() => ({}));
  const { email, phone, password, name, role, activity } = body ?? {};
  if (!email || !password || !name || !role) {
    return Response.json({ error: "Veuillez remplir tous les champs obligatoires." }, { status: 400 });
  }
  const emailCheck = validateEmail(String(email));
  if (!emailCheck.ok) {
    return Response.json({ error: emailCheck.error }, { status: 400 });
  }
  const rawPhone = phone ? String(phone).trim() : "";
  let normalizedPhone = "";
  if (rawPhone) {
    const phoneCheck = validatePhone(rawPhone);
    if (!phoneCheck.ok) {
      return Response.json({ error: phoneCheck.error }, { status: 400 });
    }
    normalizedPhone = phoneCheck.value;
  }
  const pwdCheck = validatePassword(password);
  if (!pwdCheck.ok) {
    return Response.json({ error: pwdCheck.error }, { status: 400 });
  }
  if (!["client", "artisan", "both"].includes(role)) {
    return Response.json({ error: "Choix invalide." }, { status: 400 });
  }
  const cleanName = sanitizeText(name, 120);
  if (cleanName.length < 2) {
    return Response.json({ error: "Veuillez saisir un nom complet valide (2 caractères min)." }, { status: 400 });
  }
  const normalized = emailCheck.value;
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, normalized)).limit(1);
  if (existing.length > 0) {
    return Response.json({ error: "Un compte existe déjà avec cet email." }, { status: 409 });
  }
  const hash = await bcrypt.hash(String(password), 10);
  const user = await insertUserWithUniqueProxyjobId({
    email: normalized,
    phone: normalizedPhone,
    passwordHash: hash,
    name: cleanName,
  });

  // Le choix d'inscription active les espaces correspondants (client et/ou artisan).
  const signupRole = role as SignupRole;
  const spaces: Space[] = [];
  if (signupRole === "client" || signupRole === "both") {
    await activateSpace(user.id, "client");
    spaces.push("client");
  }
  if (signupRole === "artisan" || signupRole === "both") {
    await activateArtisanSpace(user.id, { activity: activity ? String(activity) : "Bricolage" });
    spaces.push("artisan");
  }

  const token = await createSession(user.id);
  return Response.json({ user: publicUser(user), token, spaces });
}
