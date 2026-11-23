import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, offers, proposals, artisanProfiles, messages } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { notify } from "@/lib/notify";
import type { ProposalItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const { id } = await params;
  const offer = (
    await db.select().from(offers).where(eq(offers.id, id)).limit(1)
  )[0];
  if (!offer) return Response.json({ error: "Demande introuvable" }, { status: 404 });

  const client = (
    await db.select().from(users).where(eq(users.id, offer.clientId)).limit(1)
  )[0];

  const props = await db.select().from(proposals).where(eq(proposals.offerId, id)).orderBy(proposals.createdAt);
  const artisanIds = [...new Set(props.map((p) => p.artisanId))];
  const artisans = artisanIds.length
    ? await db
        .select()
        .from(users)
        .innerJoin(artisanProfiles, eq(artisanProfiles.userId, users.id))
        .where(inArray(users.id, artisanIds))
    : [];
  const aMap = new Map(artisans.map((a) => [a.users.id, a]));
  const proposalsList: ProposalItem[] = props.map((p) => ({
    id: p.id,
    offerId: p.offerId,
    artisanId: p.artisanId,
    artisanName: aMap.get(p.artisanId)?.users.name ?? "Artisan",
    activity: aMap.get(p.artisanId)?.artisan_profiles.activity ?? "Bricolage",
    message: p.message,
    price: p.price,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  }));

  const isOwner = offer.clientId === me.id;
  const myProposal = !isOwner ? proposalsList.find((p) => p.artisanId === me.id) ?? null : null;
  // Le téléphone du client n'est révélé qu'au propriétaire ou à l'artisan dont
  // la proposition a été acceptée.
  const myAcceptedProposal = !isOwner ? proposalsList.find((p) => p.artisanId === me.id && p.status === "accepted") : null;
  const revealPhone = isOwner || !!myAcceptedProposal;

  return Response.json({
    offer: {
      id: offer.id,
      clientId: offer.clientId,
      clientName: client?.name ?? "Client",
      clientPhone: revealPhone ? client?.phone ?? "" : "",
      title: offer.title,
      description: offer.description,
      category: offer.category,
      budget: offer.budget,
      urgent: offer.urgent,
      status: offer.status,
      imageUrl: offer.imageUrl,
      createdAt: offer.createdAt.toISOString(),
    },
    proposals: isOwner ? proposalsList : [],
    myProposal,
    isMine: isOwner,
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const offer = (
    await db.select().from(offers).where(eq(offers.id, id)).limit(1)
  )[0];
  if (!offer) return Response.json({ error: "Demande introuvable" }, { status: 404 });
  if (offer.clientId !== me.id) {
    return Response.json({ error: "Seul le client peut modifier cette demande." }, { status: 403 });
  }

  const next = String(body.status ?? "");

  // ── Machine à états stricte des offres ──
  const ALLOWED_TRANSITIONS: Record<string, string[]> = {
    open: ["in_progress", "cancelled"],
    in_progress: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };
  const allowed = ALLOWED_TRANSITIONS[offer.status] ?? [];
  if (!allowed.includes(next)) {
    return Response.json(
      { error: `Transition invalide : « ${offer.status} » → « ${next} » impossible.` },
      { status: 400 }
    );
  }

  if (next === "in_progress") {
    // L'acceptation d'une proposition exige un proposalId présent ET une
    // proposition qui appartient impérativement à CETTE offre.
    const proposalId = String(body.proposalId ?? "");
    if (!proposalId) {
      return Response.json({ error: "Une proposition est requise pour démarrer la prestation." }, { status: 400 });
    }
    const proposal = (
      await db.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1)
    )[0];
    if (!proposal || proposal.id !== proposalId || proposal.offerId !== offer.id) {
      return Response.json(
        { error: "Proposition invalide ou appartenant à une autre demande." },
        { status: 400 }
      );
    }

    await db.update(proposals).set({ status: "declined" }).where(eq(proposals.offerId, offer.id));
    await db.update(proposals).set({ status: "accepted" }).where(eq(proposals.id, proposal.id));
    await db.update(offers).set({ status: "in_progress" }).where(eq(offers.id, offer.id));

    await notify(
      proposal.artisanId,
      "proposal",
      `${me.name} a accepté votre proposition pour « ${offer.title} ».`,
      "/artisan/offres?tab=candidatures"
    );
    return Response.json({ ok: true });
  }

  if (next === "completed") {
    // Une prestation ne peut être terminée que si une proposition acceptée
    // existe pour cette offre (l'artisan retenu).
    const accepted = (
      await db
        .select()
        .from(proposals)
        .where(and(eq(proposals.offerId, offer.id), eq(proposals.status, "accepted")))
        .limit(1)
    )[0];
    if (!accepted) {
      return Response.json(
        { error: "Impossible : aucune proposition acceptée pour cette demande." },
        { status: 400 }
      );
    }

    await db.update(offers).set({ status: "completed" }).where(eq(offers.id, offer.id));
    const profile = (
      await db.select().from(artisanProfiles).where(eq(artisanProfiles.userId, accepted.artisanId)).limit(1)
    )[0];
    if (profile) {
      await db
        .update(artisanProfiles)
        .set({ completedJobs: profile.completedJobs + 1 })
        .where(eq(artisanProfiles.id, profile.id));
    }
    await notify(accepted.artisanId, "completed", `La prestation « ${offer.title} » est terminée. Merci !`, "/artisan");
    await notify(me.id, "review", `La prestation « ${offer.title} » est terminée. Pensez à noter l'artisan.`, "/client/offres");
    return Response.json({ ok: true });
  }

  if (next === "cancelled") {
    await db.update(offers).set({ status: "cancelled" }).where(eq(offers.id, offer.id));
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Action invalide" }, { status: 400 });
}
