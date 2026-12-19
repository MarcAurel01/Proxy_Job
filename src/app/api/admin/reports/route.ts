import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  listAdminReports,
  updateAdminReportSecure,
  type AdminReportStatus,
} from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "reports:get", maxAttempts: 30, windowMs: 60_000, permission: "reports.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await listAdminReports(admin, {
        status: sp.get("status") ?? undefined,
        q: sp.get("q") ?? undefined,
        limit: Number(sp.get("limit") || "100"),
      });
      return { ok: true, ...data };
    }
  );
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "reports:post",
      maxAttempts: 20,
      windowMs: 60_000,
      permission: "reports.review",
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      const actionOnReported =
        body.actionOnReported === "warn" || body.actionOnReported === "suspend"
          ? body.actionOnReported
          : "none";

      return updateAdminReportSecure(admin, {
        reportId: typeof body.reportId === "string" ? body.reportId : "",
        nextStatus: typeof body.nextStatus === "string" ? (body.nextStatus as AdminReportStatus) : undefined,
        decisionReason: typeof body.decisionReason === "string" ? body.decisionReason : "",
        internalNote: typeof body.internalNote === "string" ? body.internalNote : undefined,
        actionOnReported,
        ipAddress: ip,
      });
    }
  );
}
