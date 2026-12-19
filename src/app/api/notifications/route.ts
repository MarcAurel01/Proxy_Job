import { NextRequest } from "next/server";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { eq, and, count, desc } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const [rows, unreadRows] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, me.id)).orderBy(desc(notifications.createdAt)).limit(100),
    db
      .select({ c: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, me.id), eq(notifications.read, false))),
  ]);
  return Response.json({ notifications: rows, unread: unreadRows[0]?.c ?? 0 });
}

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body?.action === "readAll") {
    await db.update(notifications).set({ read: true }).where(eq(notifications.userId, me.id));
  }
  return Response.json({ ok: true });
}
