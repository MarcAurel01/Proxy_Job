import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { verifyAdminMfaChallenge } from "@/lib/admin-mfa.server";
import { adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

/**
 * POST /api/admin/mfa/verify
 * Valide un code TOTP à 6 chiffres ou un code de récupération à usage unique
 * et émet un jeton `mfaSessionToken` lié à `uid`, `claimsVersion` et `authTimeSec`.
 */
export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "mfa:verify",
      maxAttempts: 15,
      windowMs: 300_000,
      requireMfa: false,
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json(
          { error: "Corps JSON invalide.", code: "INVALID_BODY" },
          { status: 400 }
        );
      }

      const result = await verifyAdminMfaChallenge(
        {
          uid: admin.uid,
          email: admin.email,
          proxyjobId: admin.proxyjobId,
          role: admin.role,
          claimsVersion: admin.claimsVersion,
          authTimeSec: admin.authTimeSec,
          totpCode: typeof body.totpCode === "string" ? body.totpCode : undefined,
          recoveryCode: typeof body.recoveryCode === "string" ? body.recoveryCode : undefined,
          ipAddress: ip,
        },
        {
          db: adminDb,
          getServerTimestamp: () => FieldValue.serverTimestamp(),
        }
      );

      return { ok: true, ...result };
    }
  );
}
