import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  getAdminUserDetail,
  listAdminUsers,
  moderateUserAccountSecure,
  type UserModerationAction,
} from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "users:get", maxAttempts: 30, windowMs: 60_000, permission: "users.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const uid = sp.get("uid")?.trim();
      if (uid) {
        const detail = await getAdminUserDetail(admin, uid);
        return { ok: true, ...detail };
      }
      const list = await listAdminUsers(admin, {
        q: sp.get("q") ?? undefined,
        roleFilter: sp.get("role") ?? undefined,
        statusFilter: sp.get("status") ?? undefined,
        limit: Number(sp.get("limit") || "100"),
      });
      return { ok: true, ...list };
    }
  );
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "users:post",
      maxAttempts: 15,
      windowMs: 60_000,
      permission: "users.read",
      distributedRateLimit: true,
      consumeAppCheck: true,
    },
    async ({ admin, ip }) => {
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Corps JSON invalide.", code: "INVALID_BODY" }, { status: 400 });
      }
      const action = typeof body.action === "string" ? body.action.trim() : "";
      const rawHours = body.suspendHours;
      const suspendHours =
        typeof rawHours === "number" && Number.isFinite(rawHours) ? rawHours : undefined;
      return moderateUserAccountSecure(admin, {
        targetUid: typeof body.targetUid === "string" ? body.targetUid : "",
        action: action as UserModerationAction,
        reason: typeof body.reason === "string" ? body.reason : "",
        confirmationPhrase:
          typeof body.confirmationPhrase === "string" ? body.confirmationPhrase : undefined,
        suspendHours,
        ipAddress: ip,
      });
    }
  );
}
