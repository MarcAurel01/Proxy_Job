import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import {
  getAdminNotifications,
  markAdminNotificationsRead,
} from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "notifications:get", maxAttempts: 40, windowMs: 60_000, permission: "dashboard.read" },
    async ({ admin }) => {
      const sp = new URL(req.url).searchParams;
      const data = await getAdminNotifications(admin, {
        category: sp.get("category") ?? undefined,
        limit: Number(sp.get("limit") || "60"),
      });
      return { ok: true, ...data };
    }
  );
}

export async function POST(req: NextRequest) {
  return withAdminRoute(
    req,
    {
      rateKey: "notifications:read",
      maxAttempts: 20,
      windowMs: 60_000,
      permission: "dashboard.read",
      distributedRateLimit: true,
    },
    async ({ admin }) => {
      return markAdminNotificationsRead(admin);
    }
  );
}
