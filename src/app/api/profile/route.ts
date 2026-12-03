import { NextRequest } from "next/server";
import { db } from "@/db";
import { artisanProfiles, portfolioItems } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";
import { isValidUuid, validateImageUrl, sanitizeText } from "@/lib/validation";
import { randomUUID } from "crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const profile = (
    await db.select().from(artisanProfiles).where(eq(artisanProfiles.userId, user.id)).limit(1)
  )[0];

  const portfolio = profile
    ? await db.select().from(portfolioItems).where(eq(portfolioItems.artisanId, user.id)).orderBy(portfolioItems.createdAt)
    : [];

  return Response.json({ profile, portfolio });
}

export async function PUT(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });
  if (!(await hasSpace(user.id, "artisan"))) {
    return Response.json(
      { error: "Activez d'abord l'espace Artisan (parcours « Devenir Artisan ») pour gérer votre profil professionnel." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const existing = (
    await db.select({ id: artisanProfiles.id }).from(artisanProfiles).where(eq(artisanProfiles.userId, user.id)).limit(1)
  )[0];

  const values = {
    activity: typeof body.activity === "string" && body.activity ? sanitizeText(body.activity, 80) || "Bricolage" : "Bricolage",
    entityType: (body.entityType === "entreprise" ? "entreprise" : "particulier") as "particulier" | "entreprise",
    companyName: sanitizeText(body.companyName, 120),
    description: sanitizeText(body.description, 2000),
    skills: Array.isArray(body.skills)
      ? body.skills.filter((s: unknown) => typeof s === "string").map((s: string) => sanitizeText(s, 50)).filter(Boolean).slice(0, 20)
      : [],
    availability: body.availability && typeof body.availability === "object" ? body.availability : { days: [], hours: "9h - 18h" },
  };

  if (existing) {
    await db.update(artisanProfiles).set(values).where(eq(artisanProfiles.userId, user.id));
  } else {
    await db.insert(artisanProfiles).values({ userId: user.id, ...values });
  }
  const [profile] = await db.select().from(artisanProfiles).where(eq(artisanProfiles.userId, user.id)).limit(1);
  return Response.json({ profile });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Non connecté" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { action } = body ?? {};

  if (action === "portfolio" && (await hasSpace(user.id, "artisan"))) {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) || "Réalisation" : "Réalisation";
    const beforeCheck = validateImageUrl(body.beforeUrl);
    if (!beforeCheck.ok) {
      return Response.json({ error: `Photo avant : ${beforeCheck.error}` }, { status: 400 });
    }
    const afterCheck = validateImageUrl(body.afterUrl);
    if (!afterCheck.ok) {
      return Response.json({ error: `Photo après : ${afterCheck.error}` }, { status: 400 });
    }
    const [item] = await db
      .insert(portfolioItems)
      .values({
        id: randomUUID(),
        artisanId: user.id,
        title,
        beforeUrl: beforeCheck.value,
        afterUrl: afterCheck.value,
        description: typeof body.description === "string" ? body.description.slice(0, 1000) : "",
      })
      .returning();
    return Response.json({ item });
  }

  if (action === "delete-portfolio") {
    if (!(await hasSpace(user.id, "artisan"))) {
      return Response.json({ error: "Accès réservé aux artisans." }, { status: 403 });
    }
    const itemId = String(body.itemId ?? "").trim();
    if (!isValidUuid(itemId)) {
      return Response.json({ error: "Identifiant de réalisation invalide." }, { status: 400 });
    }
    const deleted = await db
      .delete(portfolioItems)
      .where(and(eq(portfolioItems.id, itemId), eq(portfolioItems.artisanId, user.id)))
      .returning({ id: portfolioItems.id });
    if (deleted.length === 0) {
      return Response.json({ error: "Réalisation introuvable ou accès refusé." }, { status: 404 });
    }
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Action inconnue" }, { status: 400 });
}
