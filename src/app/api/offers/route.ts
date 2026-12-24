import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, offers, proposals, userSpaces } from "@/db/schema";
import { eq, inArray, and } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";
import { haversineKm } from "@/lib/distance";
import { roundPublicCoord } from "@/lib/geo";
import { AUTRES, DEFAULT_LOCATION, isStandardCategory } from "@/lib/constants";
import { matchesCategoryFilter, matchesSearchQuery } from "@/lib/search";
import { isProxyjobIdSearchQuery, normalizeProxyjobIdSearch } from "@/lib/proxyjob-id";
import { notify } from "@/lib/notify";
import { sanitizeText, validateImageUrl } from "@/lib/validation";
import type { OfferItem, ProposalItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const url = new URL(req.url);
  const mine = url.searchParams.get("mine") === "1";
  const status = url.searchParams.get("status") || "";
  const radius = Number(url.searchParams.get("radius") || 25);
  const category = url.searchParams.get("category") || "";
  const rawQ = (url.searchParams.get("q") || "").trim();
  const qId = normalizeProxyjobIdSearch(rawQ);
  const isIdSearch = isProxyjobIdSearchQuery(rawQ);
  const lat = Number(url.searchParams.get("lat") || me.lat || DEFAULT_LOCATION.lat);
  const lng = Number(url.searchParams.get("lng") || me.lng || DEFAULT_LOCATION.lng);

  if (mine) {
    const rows = await db.select().from(offers).where(eq(offers.clientId, me.id)).orderBy(offers.createdAt);
    const ids = rows.map((r) => r.id);
    const allProps = ids.length ? await db.select().from(proposals).where(inArray(proposals.offerId, ids)) : [];
    const artisanIds = [...new Set(allProps.map((p) => p.artisanId))];
    const artisans = artisanIds.length
      ? await db
          .select({ id: users.id, name: users.name, proxyjobId: users.proxyjobId })
          .from(users)
          .where(inArray(users.id, artisanIds))
      : [];
    const aMap = new Map(artisans.map((a) => [a.id, a]));
    const list: OfferItem[] = rows
      .filter((r) => !status || r.status === status)
      .map((r) => {
        const props: ProposalItem[] = allProps
          .filter((p) => p.offerId === r.id)
          .map((p) => ({
            id: p.id,
            offerId: p.offerId,
            artisanId: p.artisanId,
            artisanName: aMap.get(p.artisanId)?.name ?? "Artisan",
            artisanProxyjobId: aMap.get(p.artisanId)?.proxyjobId ?? "",
            activity: "Bricolage",
            message: p.message,
            price: p.price,
            status: p.status,
            createdAt: p.createdAt.toISOString(),
          }));
        const acceptedProp = props.find((p) => p.status === "accepted");
        return {
          id: r.id,
          clientId: r.clientId,
          clientName: me.name,
          clientProxyjobId: me.proxyjobId,
          acceptedArtisanId: acceptedProp?.artisanId ?? null,
          acceptedArtisanName: acceptedProp?.artisanName ?? null,
          acceptedArtisanProxyjobId: acceptedProp?.artisanProxyjobId ?? null,
          title: r.title,
          description: r.description,
          category: r.category,
          budget: r.budget,
          urgent: r.urgent,
          status: r.status,
          lat: typeof r.lat === "number" ? roundPublicCoord(r.lat) : null,
          lng: typeof r.lng === "number" ? roundPublicCoord(r.lng) : null,
          imageUrl: r.imageUrl,
          distanceKm: null,
          proposalCount: props.length,
          proposals: props,
          createdAt: r.createdAt.toISOString(),
        };
      });
    return Response.json({ offers: list });
  }

  const rows = (
    await db.select().from(offers).where(eq(offers.status, "open")).orderBy(offers.createdAt)
  ).filter((r) => r.clientId !== me.id);

  const clientIds = [...new Set(rows.map((r) => r.clientId))];
  const clients = clientIds.length
    ? await db
        .select({ id: users.id, name: users.name, proxyjobId: users.proxyjobId })
        .from(users)
        .where(inArray(users.id, clientIds))
    : [];
  const cMap = new Map(clients.map((c) => [c.id, c]));

  const ids = rows.map((r) => r.id);
  const allProps = ids.length ? await db.select().from(proposals).where(inArray(proposals.offerId, ids)) : [];

  const list: OfferItem[] = rows
    .map((r) => {
      const oLat = r.lat ?? me.lat ?? DEFAULT_LOCATION.lat;
      const oLng = r.lng ?? me.lng ?? DEFAULT_LOCATION.lng;
      const distanceKm = haversineKm(lat, lng, oLat, oLng);
      const props = allProps.filter((p) => p.offerId === r.id);
      const myProp = props.find((p) => p.artisanId === me.id) ?? null;
      return {
        id: r.id,
        clientId: r.clientId,
        clientName: cMap.get(r.clientId)?.name ?? "Client",
        clientProxyjobId: cMap.get(r.clientId)?.proxyjobId ?? "",
        title: r.title,
        description: r.description,
        category: r.category,
        budget: r.budget,
        urgent: r.urgent,
        status: r.status,
        lat: typeof r.lat === "number" ? roundPublicCoord(r.lat) : null,
        lng: typeof r.lng === "number" ? roundPublicCoord(r.lng) : null,
        imageUrl: r.imageUrl,
        distanceKm,
        proposalCount: props.length,
        myProposal: myProp ? { id: myProp.id, price: myProp.price, status: myProp.status } : null,
        createdAt: r.createdAt.toISOString(),
      };
    })
    .filter((o) => (isIdSearch ? true : o.distanceKm <= radius))
    .filter((o) => matchesCategoryFilter(o.category, category, isStandardCategory, AUTRES))
    .filter((o) => {
      if (!rawQ) return true;
      if (qId && o.clientProxyjobId === qId) return true;
      return matchesSearchQuery(
        [o.title, o.description, o.category, o.clientName, o.clientProxyjobId],
        rawQ
      );
    });

  list.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  return Response.json({ offers: list });
}

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });
  if (!(await hasSpace(me.id, "client"))) {
    return Response.json({ error: "Activez l'espace Client pour publier une demande." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const title = sanitizeText(body.title, 120);
  const description = sanitizeText(body.description, 2000);
  const category = sanitizeText(body.category, 60) || "Bricolage";

  if (!title || !description) {
    return Response.json({ error: "Titre et description requis." }, { status: 400 });
  }

  const imageCheck = validateImageUrl(body.imageUrl);
  if (!imageCheck.ok) {
    return Response.json({ error: imageCheck.error }, { status: 400 });
  }

  const parsedBudget =
    typeof body.budget === "number" && Number.isFinite(body.budget) && body.budget > 0 && body.budget <= 50_000_000
      ? Math.round(body.budget)
      : null;

  const [offer] = await db
    .insert(offers)
    .values({
      clientId: me.id,
      title,
      description,
      category,
      budget: parsedBudget,
      urgent: !!body.urgent,
      lat: typeof body.lat === "number" ? roundPublicCoord(body.lat) : typeof me.lat === "number" ? roundPublicCoord(me.lat) : null,
      lng: typeof body.lng === "number" ? roundPublicCoord(body.lng) : typeof me.lng === "number" ? roundPublicCoord(me.lng) : null,
      imageUrl: imageCheck.value,
    })
    .returning();

  const artisans = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .innerJoin(userSpaces, and(eq(userSpaces.userId, users.id), eq(userSpaces.space, "artisan")));
  for (const a of artisans.slice(0, 5)) {
    await notify(a.id, "offer", `${me.name} a publié une demande : « ${title} »`, "/artisan/offres");
  }

  return Response.json({ offer });
}
