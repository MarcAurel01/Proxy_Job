import { db } from "@/db";
import { userSpaces, artisanProfiles } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { Space } from "@/lib/types";

/**
 * Architecture des espaces : le compte (identité) est découplé des espaces
 * activés. Cette couche est le seul endroit qui gère l'activation, ce qui
 * permet d'ajouter de futurs espaces (rôles) sans toucher à l'authentification.
 */

export async function getUserSpaces(userId: string): Promise<Space[]> {
  const rows = await db.select({ space: userSpaces.space }).from(userSpaces).where(eq(userSpaces.userId, userId));
  return rows.map((r) => r.space);
}

export async function hasSpace(userId: string, space: Space): Promise<boolean> {
  const rows = await db
    .select({ id: userSpaces.id })
    .from(userSpaces)
    .where(and(eq(userSpaces.userId, userId), eq(userSpaces.space, space)))
    .limit(1);
  return rows.length > 0;
}

export async function activateSpace(userId: string, space: Space): Promise<void> {
  const existing = await hasSpace(userId, space);
  if (existing) return;
  await db.insert(userSpaces).values({ userId, space });
}

/**
 * Active l'espace artisan avec ses données professionnelles (créé ou mis à
 * jour). Requis par le parcours "Devenir Artisan" et l'inscription.
 */
export async function activateArtisanSpace(
  userId: string,
  data: {
    activity: string;
    entityType?: "particulier" | "entreprise";
    companyName?: string;
    description?: string;
    skills?: string[];
    availability?: { days: string[]; hours: string };
  }
): Promise<void> {
  await activateSpace(userId, "artisan");
  const existing = (
    await db.select({ id: artisanProfiles.id }).from(artisanProfiles).where(eq(artisanProfiles.userId, userId)).limit(1)
  )[0];
  const values = {
    activity: data.activity || "Bricolage",
    entityType: data.entityType ?? "particulier",
    companyName: data.companyName ?? "",
    description: data.description ?? "",
    skills: Array.isArray(data.skills) ? data.skills : [],
    availability: data.availability ?? { days: [], hours: "9h - 18h" },
  };
  if (existing) {
    await db.update(artisanProfiles).set(values).where(eq(artisanProfiles.id, existing.id));
  } else {
    await db.insert(artisanProfiles).values({ userId, ...values });
  }
}
