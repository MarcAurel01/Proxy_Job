import type { NextRequest } from "next/server";
import {
  emergencyAdminLockdownSecure,
  extractBearerToken,
} from "@/lib/admin-auth.server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { extractMfaSessionTokenFromHeaders } from "@/lib/admin-mfa.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "lockdown:post",
      maxAttempts: 5,
      windowMs: 300_000,
      permission: "admin.emergency_lockdown",
      requireRecentAuth: true,
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json(
          { error: "Corps JSON invalide.", code: "INVALID_BODY" },
          { status: 400 }
        );
      }

      const scope =
        body.scope === "non_super_admins" ? "non_super_admins" : "all_other_admins";

      const result = await emergencyAdminLockdownSecure({
        actorToken: extractBearerToken(req) ?? "",
        reason: typeof body.reason === "string" ? body.reason : "",
        confirmationPhrase:
          typeof body.confirmationPhrase === "string" ? body.confirmationPhrase : "",
        scope,
        mfaSessionToken: extractMfaSessionTokenFromHeaders(req.headers),
        appCheckToken: req.headers.get("x-firebase-appcheck"),
        ipAddress: ip,
      });

      return { ok: true, ...result };
    }
  );
}
