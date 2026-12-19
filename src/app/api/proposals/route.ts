import { db } from "@/db";
import { proposals, offers, users } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });
  if (!(await hasSpace(me.id, "artisan"))) return Response.json({ proposals: [] });

  const rows = await db
    .select()
    .from(proposals)
    .where(eq(proposals.artisanId, me.id))
    .orderBy(proposals.createdAt);

  const offerIds = [...new Set(rows.map((p) => p.offerId))];
  const offerRows = offerIds.length ? await db.select().from(offers).where(inArray(offers.id, offerIds)) : [];
  const offerMap = new Map(offerRows.map((o) => [o.id, o]));

  const clientIds = [...new Set(offerRows.map((o) => o.clientId))];
  const clientRows = clientIds.length
    ? await db
        .select({ id: users.id, name: users.name, proxyjobId: users.proxyjobId })
        .from(users)
        .where(inArray(users.id, clientIds))
    : [];
  const clientMap = new Map(clientRows.map((c) => [c.id, c]));

  const list = rows.map((p) => {
    const offer = offerMap.get(p.offerId);
    const client = offer ? clientMap.get(offer.clientId) : undefined;
    return {
      id: p.id,
      offerId: p.offerId,
      title: offer?.title ?? "Demande supprimée",
      category: offer?.category ?? "",
      urgent: offer?.urgent ?? false,
      offerStatus: offer?.status ?? "open",
      budget: offer?.budget ?? null,
      price: p.price,
      message: p.message,
      status: p.status,
      clientProxyjobId: client?.proxyjobId ?? "",
      clientName: offer ? client?.name ?? "Client" : "Client",
      createdAt: p.createdAt.toISOString(),
    };
  });

  return Response.json({ proposals: list });
}
