import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { listAdminAuditLogs } from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "audit:get", maxAttempts: 30, windowMs: 60_000, permission: "audit.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await listAdminAuditLogs(admin, {
        action: sp.get("action") ?? undefined,
        adminUid: sp.get("adminUid") ?? undefined,
        targetId: sp.get("targetId") ?? undefined,
        outcome: sp.get("outcome") ?? undefined,
        q: sp.get("q") ?? undefined,
        limit: Number(sp.get("limit") || "100"),
      });
      return { ok: true, ...data };
    }
  );
}
