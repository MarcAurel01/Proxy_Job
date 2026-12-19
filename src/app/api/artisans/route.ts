import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, userSpaces, favorites, reviews } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { haversineKm } from "@/lib/distance";
import { AUTRES, DEFAULT_LOCATION, isStandardCategory } from "@/lib/constants";
import { isProxyjobIdSearchQuery, normalizeProxyjobIdSearch } from "@/lib/proxyjob-id";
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
  const rawQ = (url.searchParams.get("q") || "").trim();
  const q = rawQ.toLowerCase();
  const qId = normalizeProxyjobIdSearch(rawQ);
  const isIdSearch = isProxyjobIdSearchQuery(rawQ);
  const latParam = url.searchParams.get("lat");
  const lngParam = url.searchParams.get("lng");
  const hasViewerCoords = Boolean(latParam && lngParam);
  const lat = Number(latParam || DEFAULT_LOCATION.lat);
  const lng = Number(lngParam || DEFAULT_LOCATION.lng);
  const sort = url.searchParams.get("sort") || "distance";

  // Seuls les utilisateurs ayant activé l'espace Artisan apparaissent.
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
    .innerJoin(userSpaces, and(eq(userSpaces.userId, users.id), eq(userSpaces.space, "artisan")));

  const allReviews = await db
    .select({ artisanId: reviews.artisanId, rating: reviews.rating })
    .from(reviews);
  const favRows = me
    ? await db.select({ artisanId: favorites.artisanId }).from(favorites).where(eq(favorites.userId, me.id))
    : [];
  const favSet = new Set(favRows.map((f) => f.artisanId));

  const list: ArtisanListItem[] = rows
    .map(({ user: u, profile: p }) => {
      const uLat = u.lat ?? DEFAULT_LOCATION.lat;
      const uLng = u.lng ?? DEFAULT_LOCATION.lng;
      const distanceKm = haversineKm(lat, lng, uLat, uLng);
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
        distanceKm: hasViewerCoords || (typeof me.lat === "number" && typeof me.lng === "number") ? distanceKm : null,
        rating,
        reviewCount: revs.length,
        completedJobs: p.completedJobs,
        views: u.id === me.id ? p.views : 0,
        isFavorite: favSet.has(u.id),
        availability: p.availability,
      } satisfies ArtisanListItem;
    })
    .filter((a) => (isIdSearch ? true : a.distanceKm !== null && a.distanceKm <= radius))
    .filter((a) => {
      if (!category || category === "Tous") return true;
      if (category === AUTRES) return !isStandardCategory(a.activity);
      return a.activity.toLowerCase() === category.toLowerCase();
    })
    .filter((a) => {
      if (!q) return true;
      if (qId && a.proxyjob_id === qId) return true;
      return `${a.name} ${a.activity} ${a.proxyjob_id} ${(a.skills || []).join(" ")}`.toLowerCase().includes(q);
    });

  const distVal = (d: number | null) => d ?? Number.MAX_SAFE_INTEGER;
  list.sort((a, b) =>
    sort === "rating"
      ? b.rating - a.rating || distVal(a.distanceKm) - distVal(b.distanceKm)
      : distVal(a.distanceKm) - distVal(b.distanceKm)
  );

  return Response.json({ artisans: list, count: list.length });
}
