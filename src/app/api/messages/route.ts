import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, artisanProfiles, messages } from "@/db/schema";
import { eq, and, or, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { isValidUuid, sanitizeText, validateImageUrl } from "@/lib/validation";
import type { Conversation } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const url = new URL(req.url);
  const withId = url.searchParams.get("with");

  if (withId) {
    if (!isValidUuid(withId)) {
      return Response.json({ error: "Identifiant d'interlocuteur invalide." }, { status: 400 });
    }
    await db
      .update(messages)
      .set({ read: true })
      .where(and(eq(messages.receiverId, me.id), eq(messages.senderId, withId)));
    const thread = await db
      .select()
      .from(messages)
      .where(
        or(
          and(eq(messages.senderId, me.id), eq(messages.receiverId, withId)),
          and(eq(messages.senderId, withId), eq(messages.receiverId, me.id))
        )
      )
      .orderBy(messages.createdAt);
    const [otherRow, artRow] = await Promise.all([
      db
        .select({
          id: users.id,
          proxyjob_id: users.proxyjobId,
          name: users.name,
          avatar: users.avatar,
        })
        .from(users)
        .where(eq(users.id, withId))
        .limit(1),
      db
        .select({ id: artisanProfiles.id })
        .from(artisanProfiles)
        .where(eq(artisanProfiles.userId, withId))
        .limit(1),
    ]);
    const other = otherRow[0]
      ? {
          id: otherRow[0].id,
          proxyjob_id: otherRow[0].proxyjob_id,
          name: otherRow[0].name,
          avatar: otherRow[0].avatar,
          isArtisan: Boolean(artRow[0]),
        }
      : null;
    return Response.json({ thread, other });
  }

  const all = await db
    .select()
    .from(messages)
    .where(or(eq(messages.senderId, me.id), eq(messages.receiverId, me.id)))
    .orderBy(messages.createdAt);

  const otherIds = [...new Set(all.map((m) => (m.senderId === me.id ? m.receiverId : m.senderId)))];
  const others = otherIds.length
    ? await db
        .select({ id: users.id, name: users.name, avatar: users.avatar })
        .from(users)
        .where(inArray(users.id, otherIds))
    : [];
  const nameMap = new Map(others.map((o) => [o.id, o.name]));
  const avatarMap = new Map(others.map((o) => [o.id, o.avatar]));

  const map = new Map<string, Conversation>();
  for (const m of all) {
    const otherId = m.senderId === me.id ? m.receiverId : m.senderId;
    const existing = map.get(otherId);
    const conv: Conversation = {
      otherId,
      otherName: nameMap.get(otherId) ?? "Utilisateur",
      otherAvatar: avatarMap.get(otherId) ?? "",
      lastContent: m.content,
      lastAt: m.createdAt.toISOString(),
      unread: (existing?.unread ?? 0) + (m.receiverId === me.id && !m.read ? 1 : 0),
    };
    map.set(otherId, conv);
  }

  const conversations = [...map.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  return Response.json({ conversations });
}

export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const to = String(body.to ?? "").trim();
  const content = sanitizeText(body.content, 2000);
  const imageCheck = validateImageUrl(body.imageUrl);
  if (!imageCheck.ok) {
    return Response.json({ error: imageCheck.error }, { status: 400 });
  }
  const imageUrl = imageCheck.value;
  if (!isValidUuid(to) || to === me.id || (!content && !imageUrl)) {
    return Response.json({ error: "Message invalide" }, { status: 400 });
  }
  const target = (
    await db.select({ id: users.id }).from(users).where(eq(users.id, to)).limit(1)
  )[0];
  if (!target) return Response.json({ error: "Destinataire introuvable" }, { status: 404 });

  const [message] = await db
    .insert(messages)
    .values({
      senderId: me.id,
      receiverId: to,
      content,
      imageUrl,
    })
    .returning();
  return Response.json({ message });
}
