import type { NextRequest } from "next/server";
import { writeAdminAuditLog } from "@/lib/admin-auth.server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { revokeAllServerMfaSessionsForUid } from "@/lib/admin-mfa.server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "session:get", maxAttempts: 30, windowMs: 60_000 },
    async ({ admin }) => ({
      ok: true,
      admin: {
        uid: admin.uid,
        email: admin.email,
        proxyjobId: admin.proxyjobId,
        role: admin.role,
        permissions: admin.permissions,
        claimsVersion: admin.claimsVersion,
        authTimeSec: admin.authTimeSec,
        sessionExpiresAtSec: admin.sessionExpiresAtSec,
        mfaFactor: admin.mfaFactor,
        serverTotpEnrolled: admin.serverTotpEnrolled,
        appCheckVerified: admin.appCheckVerified,
      },
    })
  );
}

export async function DELETE(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "session:revoke", maxAttempts: 15, windowMs: 60_000 },
    async ({ admin, ip }) => {
      await Promise.all([
        adminAuth.revokeRefreshTokens(admin.uid),
        revokeAllServerMfaSessionsForUid(admin.uid, { db: adminDb }),
      ]);

      const auditLogId = await writeAdminAuditLog({
        adminUid: admin.uid,
        adminEmail: admin.email,
        adminProxyjobId: admin.proxyjobId,
        adminRole: admin.role,
        action: "admin.session_revoke",
        targetType: "admin_session",
        targetId: admin.uid,
        reason: "Révocation volontaire de la session administrative",
        outcome: "allowed",
        ipAddress: ip,
      });

      return { ok: true, revoked: true, auditLogId };
    }
  );
}
