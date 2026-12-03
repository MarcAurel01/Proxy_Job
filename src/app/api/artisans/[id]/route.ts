import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, portfolioItems, reviews, favorites, messages } from "@/db/schema";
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
    await db.select().from(users).where(eq(users.id, id)).limit(1)
  )[0];
  if (!user) return Response.json({ error: "Artisan introuvable" }, { status: 404 });

  let profile = (
    await db.select().from(artisanProfiles).where(eq(artisanProfiles.userId, user.id)).limit(1)
  )[0];

  if (!profile) {
    profile = {
      id: "",
      userId: user.id,
      activity: "Bricolage",
      entityType: "particulier",
      companyName: "",
      description: "",
      skills: [],
      availability: { days: [], hours: "9h - 18h" },
      views: 0,
      completedJobs: 0,
      createdAt: new Date(),
    };
  } else {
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
  let lastMessage = null;
  if (me) {
    isFavorite = (
      await db
        .select({ id: favorites.id })
        .from(favorites)
        .where(and(eq(favorites.userId, me.id), eq(favorites.artisanId, user.id)))
        .limit(1)
    ).length > 0;
    const last = (
      await db
        .select({ content: messages.content, createdAt: messages.createdAt })
        .from(messages)
        .where(
          and(
            eq(messages.senderId, me.id),
            eq(messages.receiverId, user.id)
          )
        )
        .orderBy(messages.createdAt)
        .limit(1)
    )[0];
    lastMessage = last ?? null;
  }

  const uLat = user.lat ?? DEFAULT_LOCATION.lat;
  const uLng = user.lng ?? DEFAULT_LOCATION.lng;
  const distanceKm = haversineKm(lat, lng, uLat, uLng);

  return Response.json({
    artisan: {
      id: user.id,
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
      views: profile.views,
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
