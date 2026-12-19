import { NextRequest } from "next/server";
import { db } from "@/db";
import { offers, proposals } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";
import { notify } from "@/lib/notify";
import { isValidUuid, sanitizeText } from "@/lib/validation";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });
  if (!(await hasSpace(me.id, "artisan"))) {
    return Response.json({ error: "Activez d'abord votre espace Artisan pour postuler." }, { status: 403 });
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    return Response.json({ error: "Identifiant de demande invalide." }, { status: 400 });
  }
  const body = await req.json().catch(() => ({}));
  const offer = (
    await db.select().from(offers).where(eq(offers.id, id)).limit(1)
  )[0];
  if (!offer || offer.status !== "open") {
    return Response.json({ error: "Cette demande n'est plus ouverte." }, { status: 400 });
  }
  if (offer.clientId === me.id) {
    return Response.json({ error: "Vous ne pouvez pas postuler à votre propre demande." }, { status: 400 });
  }

  const existing = (
    await db
      .select({ id: proposals.id })
      .from(proposals)
      .where(and(eq(proposals.offerId, id), eq(proposals.artisanId, me.id)))
      .limit(1)
  )[0];
  if (existing) {
    return Response.json({ error: "Vous avez déjà postulé à cette demande." }, { status: 409 });
  }

  const [proposal] = await db
    .insert(proposals)
    .values({
      offerId: id,
      artisanId: me.id,
      message: sanitizeText(body.message, 500),
      price:
        typeof body.price === "number" &&
        Number.isFinite(body.price) &&
        body.price > 0 &&
        body.price <= 50_000_000
          ? Math.round(body.price)
          : null,
    })
    .returning();

  await notify(offer.clientId, "proposal", `${me.name} a répondu à votre demande « ${offer.title} ».`, "/client/offres");

  return Response.json({ proposal });
}
