import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  getAdminAppConfig,
  updateAppConfigSecure,
} from "@/lib/admin-finance-config.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "config:get", maxAttempts: 30, windowMs: 60_000, permission: "config.read" },
    async ({ admin }) => {
      const data = await getAdminAppConfig(admin);
      return { ok: true, ...data };
    }
  );
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "config:post",
      maxAttempts: 15,
      windowMs: 60_000,
      permission: "config.write",
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      return updateAppConfigSecure(admin, {
        updates:
          body.updates && typeof body.updates === "object" && !Array.isArray(body.updates)
            ? (body.updates as Record<string, unknown>)
            : {},
        reason: typeof body.reason === "string" ? body.reason : "",
        confirmCritical: typeof body.confirmCritical === "string" ? body.confirmCritical : undefined,
        ipAddress: ip,
      });
    }
  );
}
