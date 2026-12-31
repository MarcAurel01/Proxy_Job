import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { listAdminFeedback, updateAdminFeedback } from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "feedback:get", maxAttempts: 40, windowMs: 60_000, permission: "reports.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await listAdminFeedback(admin, {
        kind: sp.get("kind") ?? undefined,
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
      rateKey: "feedback:post",
      maxAttempts: 25,
      windowMs: 60_000,
      permission: "reports.resolve",
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      return updateAdminFeedback(admin, {
        feedbackId: typeof body.feedbackId === "string" ? body.feedbackId : "",
        status: typeof body.status === "string" ? body.status : "",
        internalNote: typeof body.internalNote === "string" ? body.internalNote : undefined,
        reason: typeof body.reason === "string" ? body.reason : "",
        ipAddress: ip,
      });
    }
  );
}
