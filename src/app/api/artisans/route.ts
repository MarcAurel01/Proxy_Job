import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, userSpaces, favorites, reviews } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { haversineKm } from "@/lib/distance";
import { AUTRES, DEFAULT_LOCATION, isStandardCategory } from "@/lib/constants";
import type { ArtisanListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const limit = checkRateLimit(`artisans:list:${me.id}`, 60, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSeconds, "Trop de requêtes sur l'annuaire artisans.");
  }
  const url = new URL(req.url);
  const category = url.searchParams.get("category") || "";
  const radius = Number(url.searchParams.get("radius") || 25);
  const q = (url.searchParams.get("q") || "").toLowerCase();
  const lat = Number(url.searchParams.get("lat") || DEFAULT_LOCATION.lat);
  const lng = Number(url.searchParams.get("lng") || DEFAULT_LOCATION.lng);
  const sort = url.searchParams.get("sort") || "distance";

  // Seuls les utilisateurs ayant activé l'espace Artisan apparaissent.
  const rows = await db
    .select()
    .from(artisanProfiles)
    .innerJoin(users, eq(artisanProfiles.userId, users.id))
    .innerJoin(userSpaces, and(eq(userSpaces.userId, users.id), eq(userSpaces.space, "artisan")));

  const allReviews = await db.select().from(reviews);
  const favRows = me
    ? await db.select({ artisanId: favorites.artisanId }).from(favorites).where(eq(favorites.userId, me.id))
    : [];
  const favSet = new Set(favRows.map((f) => f.artisanId));

  const list: ArtisanListItem[] = rows
    .map(({ users: u, artisan_profiles: p }) => {
      const uLat = u.lat ?? DEFAULT_LOCATION.lat;
      const uLng = u.lng ?? DEFAULT_LOCATION.lng;
      const distanceKm = haversineKm(lat, lng, uLat, uLng);
      const revs = allReviews.filter((r) => r.artisanId === u.id);
      const rating = revs.length ? revs.reduce((s, r) => s + r.rating, 0) / revs.length : 0;
      return {
        id: u.id,
        name: u.name,
        avatar: u.avatar,
        activity: p.activity,
        entityType: p.entityType,
        companyName: p.companyName,
        description: p.description,
        skills: p.skills,
        city: u.city,
        lat: u.lat,
        lng: u.lng,
        distanceKm,
        rating,
        reviewCount: revs.length,
        completedJobs: p.completedJobs,
        views: p.views,
        isFavorite: favSet.has(u.id),
        availability: p.availability,
      } satisfies ArtisanListItem;
    })
    .filter((a) => a.distanceKm !== null && a.distanceKm <= radius)
    .filter((a) => {
      if (!category || category === "Tous") return true;
      if (category === AUTRES) return !isStandardCategory(a.activity);
      return a.activity.toLowerCase() === category.toLowerCase();
    })
    .filter((a) => (q ? `${a.name} ${a.activity} ${(a.skills || []).join(" ")}`.toLowerCase().includes(q) : true));

  const distVal = (d: number | null) => d ?? Number.MAX_SAFE_INTEGER;
  list.sort((a, b) =>
    sort === "rating"
      ? b.rating - a.rating || distVal(a.distanceKm) - distVal(b.distanceKm)
      : distVal(a.distanceKm) - distVal(b.distanceKm)
  );

  return Response.json({ artisans: list, count: list.length });
}
