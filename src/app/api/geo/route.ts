import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return Response.json({ error: "Coordonnées invalides" }, { status: 400 });
  }
  await db
    .update(users)
    .set({ lat, lng, city: typeof body.city === "string" && body.city ? body.city : undefined })
    .where(eq(users.id, me.id));
  return Response.json({ ok: true });
}
