import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser, publicUser } from "@/lib/auth";
import { verifyOtp, type OtpChannel } from "@/lib/otp";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

const VERIFY_WINDOW_MS = 15 * 60 * 1000;

export const dynamic = "force-dynamic";

/**
 * Vérification OTP réelle côté serveur : le code soumis est confronté au code
 * stocké (avec expiration, usage unique et limite de tentatives).
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`verify:ip:${ip}`, 15, VERIFY_WINDOW_MS);
  if (!ipLimit.allowed) return rateLimitResponse(ipLimit.retryAfterSeconds);
  const userLimit = checkRateLimit(`verify:user:${user.id}`, 10, VERIFY_WINDOW_MS);
  if (!userLimit.allowed) return rateLimitResponse(userLimit.retryAfterSeconds);

  const body = await req.json().catch(() => ({}));
  const emailCode = typeof body.emailCode === "string" ? body.emailCode.trim() : "";
  const phoneCode = typeof body.phoneCode === "string" ? body.phoneCode.trim() : "";

  if (!emailCode && !phoneCode) {
    return Response.json({ error: "Saisissez au moins un code de vérification." }, { status: 400 });
  }

  const patch: { emailVerified?: boolean; phoneVerified?: boolean } = {};
  const errors: string[] = [];

  if (emailCode) {
    const res = await verifyOtp(user.id, "email" as OtpChannel, emailCode);
    if (res.ok) patch.emailVerified = true;
    else errors.push(`Email : ${reasonToFr(res.reason)}`);
  }

  if (phoneCode) {
    const res = await verifyOtp(user.id, "phone" as OtpChannel, phoneCode);
    if (res.ok) patch.phoneVerified = true;
    else errors.push(`Téléphone : ${reasonToFr(res.reason)}`);
  }

  if (errors.length > 0) {
    return Response.json({ error: errors.join(" · ") }, { status: 400 });
  }
  if (Object.keys(patch).length === 0) {
    return Response.json({ user: publicUser(user) });
  }

  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, user.id))
    .returning();

  return Response.json({ user: publicUser(updated) });
}

function reasonToFr(reason: string): string {
  switch (reason) {
    case "expired":
      return "code expiré, demandez un nouveau code";
    case "used":
      return "code déjà utilisé";
    case "locked":
      return "trop de tentatives, demandez un nouveau code";
    case "not_found":
      return "aucun code envoyé";
    default:
      return "code incorrect";
  }
}
