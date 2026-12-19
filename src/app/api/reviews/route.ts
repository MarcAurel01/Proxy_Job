import { NextRequest } from "next/server";
import { db } from "@/db";
import { reviews, users, offers, proposals } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";
import { notify } from "@/lib/notify";
import { isValidUuid, sanitizeText } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const rows = await db.select().from(reviews).where(eq(reviews.artisanId, me.id)).orderBy(reviews.createdAt);
  const clientIds = [...new Set(rows.map((r) => r.clientId))];
  const clients = clientIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, clientIds)) : [];
  const nameMap = new Map(clients.map((c) => [c.id, c.name]));

  const list = rows.map((r) => ({
    id: r.id,
    clientName: nameMap.get(r.clientId) ?? "Client",
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
  }));
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;

  return Response.json({ reviews: list, count: list.length, avg });
}

/**
 * Création d'un avis : sécurisée. Le client doit posséder une offre TERMINÉE
 * pour laquelle l'artisan visé a une proposition acceptée. Un avis unique par
 * couple (offre, artisan) est imposé.
 */
export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });
  if (!(await hasSpace(me.id, "client"))) {
    return Response.json({ error: "Seul un client peut déposer un avis." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const artisanId = String(body.artisanId ?? "").trim();
  const offerId = String(body.offerId ?? "").trim();
  const rating = Number(body.rating);

  if (!isValidUuid(artisanId) || artisanId === me.id) {
    return Response.json({ error: "Artisan invalide." }, { status: 400 });
  }
  if (!isValidUuid(offerId)) {
    return Response.json({ error: "Une demande (offre) valide est requise pour déposer un avis." }, { status: 400 });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return Response.json({ error: "La note doit être comprise entre 1 et 5." }, { status: 400 });
  }
  const comment = sanitizeText(body.comment, 1000);

  // 1. L'offre doit exister et appartenir au client.
  const offer = (await db.select().from(offers).where(eq(offers.id, offerId)).limit(1))[0];
  if (!offer) return Response.json({ error: "Demande introuvable." }, { status: 404 });
  if (offer.clientId !== me.id) {
    return Response.json({ error: "Vous ne pouvez noter que vos propres prestations." }, { status: 403 });
  }
  // 2. La prestation doit être terminée.
  if (offer.status !== "completed") {
    return Response.json({ error: "Vous ne pouvez noter qu'une prestation terminée." }, { status: 400 });
  }
  // 3. L'artisan visé doit avoir une proposition acceptée sur cette offre.
  const proposal = (
    await db
      .select({ id: proposals.id })
      .from(proposals)
      .where(and(eq(proposals.offerId, offerId), eq(proposals.artisanId, artisanId), eq(proposals.status, "accepted")))
      .limit(1)
  )[0];
  if (!proposal) {
    return Response.json({ error: "Aucune prestation validée avec cet artisan pour cette demande." }, { status: 400 });
  }
  // 4. Anti-doublon : un seul avis par couple (offre, artisan).
  const existing = (
    await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.offerId, offerId), eq(reviews.artisanId, artisanId), eq(reviews.clientId, me.id)))
      .limit(1)
  )[0];
  if (existing) {
    return Response.json({ error: "Vous avez déjà déposé un avis pour cette prestation." }, { status: 409 });
  }

  const [review] = await db
    .insert(reviews)
    .values({ clientId: me.id, artisanId, offerId, rating, comment })
    .returning();

  await notify(artisanId, "review", `${me.name} vous a attribué ${rating}/5.`, "/artisan");
  return Response.json({ review });
}
