import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { listAdminOffers, moderateOfferSecure } from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "offers:get", maxAttempts: 30, windowMs: 60_000, permission: "offers.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await listAdminOffers(admin, {
        status: sp.get("status") ?? undefined,
        suspiciousOnly: sp.get("suspicious") === "true",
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
      rateKey: "offers:post",
      maxAttempts: 20,
      windowMs: 60_000,
      permission: "offers.moderate",
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      const action = typeof body.action === "string" ? body.action.trim() : "";
      return moderateOfferSecure(admin, {
        offerId: typeof body.offerId === "string" ? body.offerId : "",
        action: action as "flag_suspicious" | "unflag_suspicious" | "cancel_by_admin" | "complete",
        reason: typeof body.reason === "string" ? body.reason : "",
        ipAddress: ip,
      });
    }
  );
}
