import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { verificationCodes } from "@/db/schema";
import { eq, and, desc, count, gte } from "drizzle-orm";

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
/** Cooldown entre deux demandes de code (même canal). */
const RESEND_COOLDOWN_MS = 60 * 1000;
/** Nombre maximal de codes générés par heure et par canal. */
const MAX_PER_HOUR = 5;

export type OtpChannel = "email" | "phone";

export type IssueResult =
  | { ok: true; code: string }
  | { ok: false; reason: "cooldown"; waitSeconds: number }
  | { ok: false; reason: "rate_limited" };

/**
 * Génère un code à 6 chiffres et stocke UNIQUEMENT son hash (bcrypt) en base
 * avec expiration. Applique un cooldown (60 s) et un quota (5/heure).
 */
export async function issueOtp(userId: string, channel: OtpChannel): Promise<IssueResult> {
  // 1. Cooldown : pas de nouveau code avant 60 s sur le même canal.
  const last = (
    await db
      .select()
      .from(verificationCodes)
      .where(and(eq(verificationCodes.userId, userId), eq(verificationCodes.channel, channel)))
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1)
  )[0];
  if (last) {
    const elapsed = Date.now() - last.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      return { ok: false, reason: "cooldown", waitSeconds };
    }
  }

  // 2. Quota : maximum 5 codes par heure sur le même canal.
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recent = (
    await db
      .select({ c: count() })
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, userId),
          eq(verificationCodes.channel, channel),
          gte(verificationCodes.createdAt, hourAgo)
        )
      )
  )[0];
  if ((recent?.c ?? 0) >= MAX_PER_HOUR) {
    return { ok: false, reason: "rate_limited" };
  }

  // 3. Génération + stockage du hash uniquement.
  const code = String(randomInt(0, 999999)).padStart(6, "0");
  const hash = await bcrypt.hash(code, 8);
  const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60 * 1000);
  await db.insert(verificationCodes).values({ userId, channel, code: hash, expiresAt });
  return { ok: true, code };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "expired" | "used" | "not_found" | "wrong" | "locked" };

/**
 * Valide un code OTP : existence, expiration, tentatives, puis comparaison des
 * hash (bcrypt). Marque le code comme utilisé en cas de succès.
 */
export async function verifyOtp(
  userId: string,
  channel: OtpChannel,
  input: string
): Promise<VerifyResult> {
  const row = (
    await db
      .select()
      .from(verificationCodes)
      .where(and(eq(verificationCodes.userId, userId), eq(verificationCodes.channel, channel)))
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1)
  )[0];

  if (!row) return { ok: false, reason: "not_found" };
  if (row.used) return { ok: false, reason: "used" };
  if (new Date() > row.expiresAt) return { ok: false, reason: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "locked" };

  const matches = await bcrypt.compare(input.trim(), row.code);
  if (!matches) {
    await db
      .update(verificationCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(verificationCodes.id, row.id));
    return { ok: false, reason: "wrong" };
  }

  await db.update(verificationCodes).set({ used: true }).where(eq(verificationCodes.id, row.id));
  return { ok: true };
}
