import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, reports } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const reportedId = String(body.reportedId ?? "");
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  if (!reportedId || reportedId === me.id || reason.length < 10) {
    return Response.json({ error: "Signalement invalide (motif trop court)." }, { status: 400 });
  }
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.id, reportedId)).limit(1)
  )[0];
  if (!target) return Response.json({ error: "Utilisateur introuvable" }, { status: 404 });

  await db.insert(reports).values({ reporterId: me.id, reportedId, reason });
  return Response.json({ ok: true });
}
