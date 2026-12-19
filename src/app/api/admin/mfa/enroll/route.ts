import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  confirmAdminMfaEnrollment,
  startAdminMfaEnrollment,
} from "@/lib/admin-mfa.server";
import { adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

/**
 * POST /api/admin/mfa/enroll
 * - `{ action: "start" }`: génère un secret TOTP chiffré en attente (`otpauthUri` + clé manuelle).
 * - `{ action: "confirm", totpCode: "123456" }`: active la MFA et génère les 8 codes de secours.
 */
export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "mfa:enroll",
      maxAttempts: 10,
      windowMs: 300_000,
      requireMfa: false,
      requireRecentAuth: true,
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

      const action = typeof body.action === "string" ? body.action.trim() : "";
      if (action !== "start" && action !== "confirm") {
        return Response.json(
          { error: "Action MFA explicite requise (start ou confirm).", code: "INVALID_INPUT" },
          { status: 400 }
        );
      }

      const mfaDeps = {
        db: adminDb,
        getServerTimestamp: () => FieldValue.serverTimestamp(),
      };
      const hasValidActiveMfaProof = admin.mfaFactor !== null;

      if (action === "start") {
        const started = await startAdminMfaEnrollment(
          {
            uid: admin.uid,
            email: admin.email,
            proxyjobId: admin.proxyjobId,
            role: admin.role,
            hasValidActiveMfaProof,
            ipAddress: ip,
          },
          mfaDeps
        );
        return { ok: true, ...started };
      }

      const totpCode = typeof body.totpCode === "string" ? body.totpCode : "";
      const confirmed = await confirmAdminMfaEnrollment(
        {
          uid: admin.uid,
          email: admin.email,
          proxyjobId: admin.proxyjobId,
          role: admin.role,
          claimsVersion: admin.claimsVersion,
          authTimeSec: admin.authTimeSec,
          totpCode,
          hasValidActiveMfaProof,
          ipAddress: ip,
        },
        mfaDeps
      );
      return { ok: true, ...confirmed };
    }
  );
}
