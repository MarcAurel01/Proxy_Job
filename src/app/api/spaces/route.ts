import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getUserSpaces, activateSpace, activateArtisanSpace, hasSpace } from "@/lib/spaces";
import { AUTRES } from "@/lib/constants";
import type { Space } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Active un espace pour l'utilisateur connecté (sans créer de nouveau compte).
 * - space = "client"  : aucune donnée pro requise.
 * - space = "artisan" : parcours "Devenir Artisan", données pro requises.
 */
export async function POST(req: NextRequest) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const space = String(body.space ?? "") as Space;

  if (space === "client") {
    if (await hasSpace(me.id, "client")) {
      return Response.json({ error: "L'espace Client est déjà activé." }, { status: 409 });
    }
    await activateSpace(me.id, "client");
    const spaces = await getUserSpaces(me.id);
    return Response.json({ ok: true, spaces });
  }

  if (space === "artisan") {
    const profile = body.profile ?? {};
    let activity = typeof profile.activity === "string" ? profile.activity.trim() : "";
    if (activity === AUTRES) activity = typeof profile.customActivity === "string" ? profile.customActivity.trim() : "";
    if (!activity) {
      return Response.json({ error: "Précisez votre activité professionnelle." }, { status: 400 });
    }
    await activateArtisanSpace(me.id, {
      activity,
      entityType: profile.entityType === "entreprise" ? "entreprise" : "particulier",
      companyName: typeof profile.companyName === "string" ? profile.companyName : "",
      description: typeof profile.description === "string" ? profile.description : "",
      skills: Array.isArray(profile.skills) ? profile.skills.filter((s: unknown) => typeof s === "string") : [],
      availability:
        profile.availability && typeof profile.availability === "object"
          ? profile.availability
          : { days: [], hours: "9h - 18h" },
    });
    const spaces = await getUserSpaces(me.id);
    return Response.json({ ok: true, spaces });
  }

  return Response.json({ error: "Espace inconnu." }, { status: 400 });
}
