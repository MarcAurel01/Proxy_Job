import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser, publicUser } from "@/lib/auth";
import { validatePhone } from "@/lib/validation";

/**
 * Mise à jour de l'identité (pas des espaces : ceux-ci se gèrent via
 * /api/spaces avec leur parcours dédié "Devenir Artisan" / "Activer Client").
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
  if (typeof body.phone === "string") {
    const phoneCheck = validatePhone(body.phone);
    if (!phoneCheck.ok) {
      return Response.json({ error: phoneCheck.error }, { status: 400 });
    }
    patch.phone = phoneCheck.value;
  }
  if (typeof body.bio === "string") patch.bio = body.bio;
  if (typeof body.avatar === "string") patch.avatar = body.avatar;
  if (typeof body.city === "string") patch.city = body.city;

  const [updated] = await db.update(users).set(patch).where(eq(users.id, user.id)).returning();
  return Response.json({ user: publicUser(updated) });
}
