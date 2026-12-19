import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, favorites, reviews } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { haversineKm } from "@/lib/distance";
import { isValidUuid } from "@/lib/validation";
import { DEFAULT_LOCATION } from "@/lib/constants";
import type { ArtisanListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const favRows = await db.select().from(favorites).where(eq(favorites.userId, me.id));
  if (favRows.length === 0) return Response.json({ artisans: [] });

  const ids = favRows.map((f) => f.artisanId);
  const rows = await db
    .select({
      user: {
        id: users.id,
        proxyjobId: users.proxyjobId,
        name: users.name,
        avatar: users.avatar,
        city: users.city,
        lat: users.lat,
        lng: users.lng,
      },
      profile: {
        activity: artisanProfiles.activity,
        entityType: artisanProfiles.entityType,
        companyName: artisanProfiles.companyName,
        description: artisanProfiles.description,
        skills: artisanProfiles.skills,
        completedJobs: artisanProfiles.completedJobs,
        views: artisanProfiles.views,
        availability: artisanProfiles.availability,
      },
    })
    .from(artisanProfiles)
    .innerJoin(users, eq(artisanProfiles.userId, users.id))
    .where(inArray(users.id, ids));

  const allReviews = await db
    .select({ artisanId: reviews.artisanId, rating: reviews.rating })
    .from(reviews)
    .where(inArray(reviews.artisanId, ids));
  const lat = me.lat ?? DEFAULT_LOCATION.lat;
  const lng = me.lng ?? DEFAULT_LOCATION.lng;

  const list: ArtisanListItem[] = rows.map(({ user: u, profile: p }) => {
    const revs = allReviews.filter((r) => r.artisanId === u.id);
    const rating = revs.length ? revs.reduce((s, r) => s + r.rating, 0) / revs.length : 0;
    return {
      id: u.id,
      proxyjob_id: u.proxyjobId,
      name: u.name,
      avatar: u.avatar,
      activity: p.activity,
      entityType: p.entityType,
      companyName: p.companyName,
      description: p.description,
      skills: p.skills,
      city: u.city,
      lat: null,
      lng: null,
      distanceKm: haversineKm(lat, lng, u.lat ?? DEFAULT_LOCATION.lat, u.lng ?? DEFAULT_LOCATION.lng),
      rating,
      reviewCount: revs.length,
      completedJobs: p.completedJobs,
      views: u.id === me.id ? p.views : 0,
      isFavorite: true,
      availability: p.availability,
    };
  });

  list.sort((a, b) => (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER));
  return Response.json({ artisans: list });
}

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const artisanId = String(body.artisanId ?? "");
  if (!isValidUuid(artisanId) || artisanId === me.id) {
    return Response.json({ error: "Artisan invalide" }, { status: 400 });
  }
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.id, artisanId)).limit(1)
  )[0];
  if (!target) return Response.json({ error: "Artisan introuvable" }, { status: 404 });

  const existing = (
    await db
      .select({ id: favorites.id })
      .from(favorites)
      .where(and(eq(favorites.userId, me.id), eq(favorites.artisanId, artisanId)))
      .limit(1)
  )[0];

  if (existing) {
    await db.delete(favorites).where(eq(favorites.id, existing.id));
    return Response.json({ favorite: false });
  }
  await db.insert(favorites).values({ userId: me.id, artisanId });
  return Response.json({ favorite: true });
}
