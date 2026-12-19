import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser, publicUser } from "@/lib/auth";
import { normalizeCurrency } from "@/lib/currency";
import { validatePhone, validateImageUrl, sanitizeText } from "@/lib/validation";

/**
 * Mise à jour de l'identité (pas des espaces : ceux-ci se gèrent via
 * /api/spaces avec leur parcours dédié "Devenir Artisan" / "Activer Client").
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if ("proxyjob_id" in body || "proxyjobId" in body) {
    return Response.json(
      { error: "L'identifiant permanent ProxyJob (PJ-XXXXXXXX) ne peut jamais être modifié." },
      { status: 403 }
    );
  }
  const patch: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) patch.name = sanitizeText(body.name, 120);
  if (typeof body.phone === "string") {
    const rawPhone = body.phone.trim();
    if (rawPhone) {
      const phoneCheck = validatePhone(rawPhone);
      if (!phoneCheck.ok) {
        return Response.json({ error: phoneCheck.error }, { status: 400 });
      }
      if (phoneCheck.value !== user.phone) {
        patch.phone = phoneCheck.value;
        patch.phoneVerified = false;
      }
    } else if (user.email) {
      if (user.phone !== "") {
        patch.phone = "";
        patch.phoneVerified = false;
      }
    } else {
      return Response.json(
        { error: "Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte." },
        { status: 400 }
      );
    }
  }
  if (typeof body.bio === "string") patch.bio = sanitizeText(body.bio, 1000);
  if (body.avatar !== undefined) {
    const avatarCheck = validateImageUrl(body.avatar);
    if (!avatarCheck.ok) {
      return Response.json({ error: avatarCheck.error }, { status: 400 });
    }
    patch.avatar = avatarCheck.value;
  }
  if (typeof body.city === "string") patch.city = sanitizeText(body.city, 100);
  if (typeof body.currency === "string") {
    patch.currency = normalizeCurrency(body.currency);
  }

  if (Object.keys(patch).length === 0) {
    return Response.json({ user: publicUser(user) });
  }
  const [updated] = await db.update(users).set(patch).where(eq(users.id, user.id)).returning();
  return Response.json({ user: publicUser(updated) });
}
