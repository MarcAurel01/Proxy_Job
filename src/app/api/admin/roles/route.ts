import type { NextRequest } from "next/server";
import {
  ADMIN_REGISTRY_COLLECTION,
  assignAdminRoleSecure,
  extractBearerToken,
  resetAdminMfaBySuperAdminSecure,
  revokeAdminAccessSecure,
} from "@/lib/admin-auth.server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  extractMfaSessionTokenFromHeaders,
  hasActiveServerTotpEnrollment,
} from "@/lib/admin-mfa.server";
import { AdminSecurityError, isAdminRole } from "@/lib/admin-security";
import { adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "roles:get", maxAttempts: 30, windowMs: 60_000, permission: "admin.team_read" },
    async () => {
      const snap = await adminDb.collection(ADMIN_REGISTRY_COLLECTION).limit(100).get();
      const mfaStates = await Promise.all(
        snap.docs.map((d) => hasActiveServerTotpEnrollment(d.id, { db: adminDb }).catch(() => false))
      );

      const admins = snap.docs.map((doc, idx) => {
        const data = doc.data();
        return {
          uid: doc.id,
          email: typeof data.email === "string" ? data.email : "",
          proxyjobId: typeof data.proxyjobId === "string" ? data.proxyjobId : null,
          role: data.role,
          status: data.status,
          claimsVersion: typeof data.claimsVersion === "number" ? data.claimsVersion : 1,
          mfaRequired: data.mfaRequired !== false,
          mfaEnrolled: mfaStates[idx] === true,
          createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
          revokedAt: typeof data.revokedAt === "string" ? data.revokedAt : null,
        };
      });

      return { ok: true, admins };
    }
  );
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "roles:post",
      maxAttempts: 10,
      windowMs: 60_000,
      permission: "admin.roles_manage",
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

      const token = extractBearerToken(req) ?? "";
      const action = typeof body.action === "string" ? body.action.trim() : "";
      const targetUid = typeof body.targetUid === "string" ? body.targetUid.trim() : "";
      const reason = typeof body.reason === "string" ? body.reason : "";
      const appCheckToken = req.headers.get("x-firebase-appcheck");
      const mfaSessionToken = extractMfaSessionTokenFromHeaders(req.headers);

      if (action === "assign") {
        if (!isAdminRole(body.role)) {
          throw new AdminSecurityError("INVALID_ROLE", "Rôle administratif invalide.", 400);
        }
        const result = await assignAdminRoleSecure({
          actorToken: token,
          targetUid,
          newRole: body.role,
          reason,
          allowPendingMfaSetup: body.allowPendingMfaSetup === true,
          mfaSessionToken,
          appCheckToken,
          ipAddress: ip,
        });
        return { ok: true, ...result };
      }

      if (action === "suspend" || action === "revoke") {
        const result = await revokeAdminAccessSecure({
          actorToken: token,
          targetUid,
          mode: action === "suspend" ? "suspended" : "revoked",
          reason,
          mfaSessionToken,
          appCheckToken,
          ipAddress: ip,
        });
        return { ok: true, ...result };
      }

      if (action === "reset_mfa") {
        const result = await resetAdminMfaBySuperAdminSecure({
          actorToken: token,
          targetUid,
          reason,
          mfaSessionToken,
          appCheckToken,
          ipAddress: ip,
        });
        return { ok: true, ...result };
      }

      return Response.json(
        { error: "Action administrative non supportée.", code: "UNSUPPORTED_ACTION" },
        { status: 400 }
      );
    }
  );
}
