import type { NextRequest } from "next/server";
import { handleAdminPreflight, withAdminRoute } from "@/lib/admin-http.server";
import { getAdminDashboardMetrics } from "@/lib/admin-ops.server";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return handleAdminPreflight(req);
}

export async function GET(req: NextRequest) {
  return withAdminRoute(
    req,
    { rateKey: "dashboard:get", maxAttempts: 30, windowMs: 60_000, permission: "dashboard.read" },
    async ({ admin }) => {
      const daysParam = Number(new URL(req.url).searchParams.get("days") || "30");
      const data = await getAdminDashboardMetrics(admin, { rangeDays: daysParam });
      return { ok: true, ...data };
    }
  );
}
