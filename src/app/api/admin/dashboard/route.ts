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
      const sp = new URL(req.url).searchParams;
      const period = sp.get("period") ?? undefined;
      const daysRaw = sp.get("days");
      const valueRaw = sp.get("value");
      const unitRaw = sp.get("unit") ?? undefined;
      const data = await getAdminDashboardMetrics(admin, {
        rangeDays: daysRaw ? Number(daysRaw) : undefined,
        period,
        value: valueRaw ? Number(valueRaw) : undefined,
        unit:
          unitRaw === "day" || unitRaw === "month" || unitRaw === "year" ? unitRaw : undefined,
      });
      return { ok: true, ...data };
    }
  );
}
