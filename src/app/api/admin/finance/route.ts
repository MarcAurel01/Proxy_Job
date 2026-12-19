import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  executeFinancialOperationSecure,
  getAdminFinanceOverview,
  type FinancialOperationType,
} from "@/lib/admin-finance-config.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "finance:get", maxAttempts: 30, windowMs: 60_000, permission: "finance.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await getAdminFinanceOverview(admin, {
        targetUid: sp.get("uid") ?? undefined,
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
      rateKey: "finance:post",
      maxAttempts: 15,
      windowMs: 60_000,
      permission: "finance.write",
      requireRecentAuth: true,
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      return executeFinancialOperationSecure(admin, {
        targetUid: typeof body.targetUid === "string" ? body.targetUid : "",
        operationType: String(body.operationType ?? "") as FinancialOperationType,
        creditsDelta: typeof body.creditsDelta === "number" ? body.creditsDelta : undefined,
        monetaryAmount: typeof body.monetaryAmount === "number" ? body.monetaryAmount : undefined,
        currency: typeof body.currency === "string" ? body.currency : undefined,
        reason: typeof body.reason === "string" ? body.reason : "",
        referenceTxId: typeof body.referenceTxId === "string" ? body.referenceTxId : undefined,
        payoutId: typeof body.payoutId === "string" ? body.payoutId : undefined,
        ipAddress: ip,
      });
    }
  );
}
