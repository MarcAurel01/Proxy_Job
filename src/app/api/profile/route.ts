import { NextRequest } from "next/server";
import { db } from "@/db";
import { artisanProfiles, portfolioItems } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { hasSpace } from "@/lib/spaces";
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
    activity: typeof body.activity === "string" && body.activity ? body.activity : "Bricolage",
    entityType: (body.entityType === "entreprise" ? "entreprise" : "particulier") as "particulier" | "entreprise",
    companyName: typeof body.companyName === "string" ? body.companyName : "",
    description: typeof body.description === "string" ? body.description : "",
    skills: Array.isArray(body.skills) ? body.skills.filter((s: unknown) => typeof s === "string") : [],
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
    const title = typeof body.title === "string" ? body.title : "Réalisation";
    const [item] = await db
      .insert(portfolioItems)
      .values({
        id: randomUUID(),
        artisanId: user.id,
        title,
        beforeUrl: typeof body.beforeUrl === "string" ? body.beforeUrl : "",
        afterUrl: typeof body.afterUrl === "string" ? body.afterUrl : "",
        description: typeof body.description === "string" ? body.description : "",
      })
      .returning();
    return Response.json({ item });
  }

  if (action === "delete-portfolio") {
    const item = (
      await db.select({ id: portfolioItems.id }).from(portfolioItems).where(eq(portfolioItems.id, String(body.itemId ?? ""))).limit(1)
    )[0];
    if (item) {
      await db.delete(portfolioItems).where(eq(portfolioItems.id, item.id));
    }
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Action inconnue" }, { status: 400 });
}
