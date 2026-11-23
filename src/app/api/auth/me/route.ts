import { db } from "@/db";
import { artisanProfiles, favorites, messages, notifications } from "@/db/schema";
import { eq, and, count } from "drizzle-orm";
import { getSessionUser, publicUser } from "@/lib/auth";
import { getUserSpaces } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const [profile, spaces, notifRows, msgRows, favRows] = await Promise.all([
    db.select().from(artisanProfiles).where(eq(artisanProfiles.userId, user.id)).limit(1).then((r) => r[0] ?? null),
    getUserSpaces(user.id),
    db
      .select({ c: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.read, false))),
    db
      .select({ c: count() })
      .from(messages)
      .where(and(eq(messages.receiverId, user.id), eq(messages.read, false))),
    db.select({ c: count() }).from(favorites).where(eq(favorites.userId, user.id)),
  ]);

  return Response.json({
    user: publicUser(user),
    spaces,
    artisanProfile: profile,
    counts: {
      notifications: notifRows[0]?.c ?? 0,
      messages: msgRows[0]?.c ?? 0,
      favorites: favRows[0]?.c ?? 0,
    },
  });
}
