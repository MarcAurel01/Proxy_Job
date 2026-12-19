import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, userSpaces, portfolioItems, reviews, favorites } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { isValidUuid } from "@/lib/validation";
import { haversineKm } from "@/lib/distance";
import { DEFAULT_LOCATION } from "@/lib/constants";
import type { ReviewItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const { id } = await params;
  if (!isValidUuid(id)) {
    return Response.json({ error: "Identifiant artisan invalide" }, { status: 400 });
  }
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get("lat") || DEFAULT_LOCATION.lat);
  const lng = Number(url.searchParams.get("lng") || DEFAULT_LOCATION.lng);

  const user = (
    await db
      .select({
        id: users.id,
        proxyjobId: users.proxyjobId,
        name: users.name,
        avatar: users.avatar,
        city: users.city,
        emailVerified: users.emailVerified,
        phoneVerified: users.phoneVerified,
        lat: users.lat,
        lng: users.lng,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1)
  )[0];
  if (!user) return Response.json({ error: "Artisan introuvable" }, { status: 404 });

  const profile = (
    await db
      .select()
      .from(artisanProfiles)
      .innerJoin(userSpaces, and(eq(userSpaces.userId, user.id), eq(userSpaces.space, "artisan")))
      .where(eq(artisanProfiles.userId, user.id))
      .limit(1)
  )[0]?.artisan_profiles;

  if (!profile) {
    return Response.json({ error: "Artisan introuvable" }, { status: 404 });
  }
  if (user.id !== me.id) {
    await db.update(artisanProfiles).set({ views: profile.views + 1 }).where(eq(artisanProfiles.id, profile.id));
  }

  const portfolio = await db.select().from(portfolioItems).where(eq(portfolioItems.artisanId, user.id)).orderBy(portfolioItems.createdAt);

  const reviewRows = await db.select().from(reviews).where(eq(reviews.artisanId, user.id)).orderBy(reviews.createdAt);
  const clientIds = [...new Set(reviewRows.map((r) => r.clientId))];
  const clients =
    clientIds.length > 0
      ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, clientIds))
      : [];
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const reviewList: ReviewItem[] = reviewRows.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    clientName: clientName.get(r.clientId) ?? "Client",
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
  }));
  const rating = reviewRows.length ? reviewRows.reduce((s, r) => s + r.rating, 0) / reviewRows.length : 0;

  let isFavorite = false;
  if (me) {
    isFavorite = (
      await db
        .select({ id: favorites.id })
        .from(favorites)
        .where(and(eq(favorites.userId, me.id), eq(favorites.artisanId, user.id)))
        .limit(1)
    ).length > 0;
  }

  const uLat = user.lat ?? DEFAULT_LOCATION.lat;
  const uLng = user.lng ?? DEFAULT_LOCATION.lng;
  const distanceKm = haversineKm(lat, lng, uLat, uLng);

  return Response.json({
    artisan: {
      id: user.id,
      proxyjob_id: user.proxyjobId,
      name: user.name,
      avatar: user.avatar,
      city: user.city,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
      activity: profile.activity,
      entityType: profile.entityType,
      companyName: profile.companyName,
      description: profile.description,
      skills: profile.skills,
      availability: profile.availability,
      views: user.id === me.id ? profile.views : 0,
      completedJobs: profile.completedJobs,
    },
    portfolio,
    reviews: reviewList,
    rating,
    reviewCount: reviewList.length,
    isFavorite,
    distanceKm,
  });
}
