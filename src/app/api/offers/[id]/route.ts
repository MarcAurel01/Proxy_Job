import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, offers, proposals, artisanProfiles, messages } from "@/db/schema";
import { eq, and, inArray, sql } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { isValidUuid, sanitizeText } from "@/lib/validation";
import type { ProposalItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getSessionUser();
  if (!me) return Response.json({ error: "Non connecté" }, { status: 401 });

  const { id } = await params;
  if (!isValidUuid(id)) {
    return Response.json({ error: "Identifiant de demande invalide." }, { status: 400 });
  }
  const offer = (
    await db.select().from(offers).where(eq(offers.id, id)).limit(1)
  )[0];
  if (!offer) return Response.json({ error: "Demande introuvable" }, { status: 404 });

  const client = (
    await db
      .select({ id: users.id, name: users.name, phone: users.phone, proxyjobId: users.proxyjobId })
      .from(users)
      .where(eq(users.id, offer.clientId))
      .limit(1)
  )[0];

  const props = await db.select().from(proposals).where(eq(proposals.offerId, id)).orderBy(proposals.createdAt);
  const artisanIds = [...new Set(props.map((p) => p.artisanId))];
  const artisans = artisanIds.length
    ? await db
        .select({
          id: users.id,
          name: users.name,
          proxyjobId: users.proxyjobId,
          activity: artisanProfiles.activity,
        })
        .from(users)
        .innerJoin(artisanProfiles, eq(artisanProfiles.userId, users.id))
        .where(inArray(users.id, artisanIds))
    : [];
  const aMap = new Map(artisans.map((a) => [a.id, a]));
  const proposalsList: ProposalItem[] = props.map((p) => ({
    id: p.id,
    offerId: p.offerId,
    artisanId: p.artisanId,
    artisanName: aMap.get(p.artisanId)?.name ?? "Artisan",
    artisanProxyjobId: aMap.get(p.artisanId)?.proxyjobId ?? "",
    activity: aMap.get(p.artisanId)?.activity ?? "Bricolage",
    message: p.message,
    price: p.price,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  }));

  const isOwner = offer.clientId === me.id;
  const myProposal = !isOwner ? proposalsList.find((p) => p.artisanId === me.id) ?? null : null;
  if (!isOwner && offer.status !== "open" && !myProposal) {
    return Response.json({ error: "Accès refusé à cette demande." }, { status: 403 });
  }
  // Le téléphone du client n'est révélé qu'au propriétaire ou à l'artisan dont
  // la proposition a été acceptée.
  const myAcceptedProposal = !isOwner ? proposalsList.find((p) => p.artisanId === me.id && p.status === "accepted") : null;
  const revealPhone = isOwner || !!myAcceptedProposal;

  return Response.json({
    offer: {
      id: offer.id,
      clientId: offer.clientId,
      clientName: client?.name ?? "Client",
      clientProxyjobId: client?.proxyjobId ?? "",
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
  if (!isValidUuid(id)) {
    return Response.json({ error: "Identifiant de demande invalide." }, { status: 400 });
  }
  const body = await req.json().catch(() => ({}));
  const offer = (
    await db.select().from(offers).where(eq(offers.id, id)).limit(1)
  )[0];
  if (!offer) return Response.json({ error: "Demande introuvable" }, { status: 404 });

  const next = String(body.status ?? "");
  const ALLOWED_TRANSITIONS: Record<string, string[]> = {
    open: ["in_progress", "cancelled"],
    in_progress: ["pending_validation", "cancelled"],
    pending_validation: ["disputed", "completed"],
    disputed: ["pending_validation"],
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

  if (next === "pending_validation") {
    const accepted = (
      await db
        .select()
        .from(proposals)
        .where(and(eq(proposals.offerId, offer.id), eq(proposals.artisanId, me.id), eq(proposals.status, "accepted")))
        .limit(1)
    )[0];
    if (!accepted || offer.clientId === me.id) {
      return Response.json({ error: "Seul l'artisan retenu peut déclarer le travail terminé." }, { status: 403 });
    }
    const updated = await db
      .update(offers)
      .set({ status: "pending_validation" })
      .where(and(eq(offers.id, offer.id), eq(offers.status, offer.status)))
      .returning({ id: offers.id });
    if (updated.length === 0) {
      return Response.json({ error: "Conflit d'état sur la demande." }, { status: 409 });
    }
    await notify(
      offer.clientId,
      "proposal",
      `${me.name} a déclaré la prestation « ${offer.title} » terminée.`,
      "/client/offres"
    );
    return Response.json({ ok: true });
  }

  if (offer.clientId !== me.id) {
    return Response.json({ error: "Seul le client peut modifier cette demande." }, { status: 403 });
  }

  if (next === "in_progress") {
    const proposalId = String(body.proposalId ?? "");
    if (!isValidUuid(proposalId)) {
      return Response.json({ error: "Une proposition valide est requise pour démarrer la prestation." }, { status: 400 });
    }
    const txResult = await db.transaction(async (tx) => {
      const proposal = (
        await tx.select().from(proposals).where(eq(proposals.id, proposalId)).limit(1)
      )[0];
      if (!proposal || proposal.id !== proposalId || proposal.offerId !== offer.id) {
        return { error: "Proposition invalide ou appartenant à une autre demande.", status: 400 as const };
      }
      const locked = await tx
        .update(offers)
        .set({ status: "in_progress" })
        .where(and(eq(offers.id, offer.id), eq(offers.status, "open")))
        .returning({ id: offers.id });
      if (locked.length === 0) {
        return { error: "Cette demande n'est plus ouverte.", status: 409 as const };
      }
      await tx.update(proposals).set({ status: "declined" }).where(eq(proposals.offerId, offer.id));
      await tx.update(proposals).set({ status: "accepted" }).where(eq(proposals.id, proposal.id));
      return { error: null as null, proposal };
    });
    if (txResult.error !== null || !txResult.proposal) {
      return Response.json({ error: txResult.error }, { status: txResult.status });
    }
    await notify(
      txResult.proposal.artisanId,
      "proposal",
      `${me.name} a accepté votre proposition pour « ${offer.title} ».`,
      "/artisan/offres?tab=candidatures"
    );
    return Response.json({ ok: true });
  }

  if (next === "disputed") {
    const reason = sanitizeText(body.reason, 500);
    if (reason.length < 4) {
      return Response.json({ error: "Précisez brièvement le problème constaté." }, { status: 400 });
    }
    const updated = await db
      .update(offers)
      .set({ status: "disputed" })
      .where(and(eq(offers.id, offer.id), eq(offers.status, "pending_validation")))
      .returning({ id: offers.id });
    if (updated.length === 0) {
      return Response.json({ error: "Conflit d'état sur la demande." }, { status: 409 });
    }
    return Response.json({ ok: true });
  }

  if (next === "completed") {
    const txResult = await db.transaction(async (tx) => {
      const accepted = (
        await tx
          .select()
          .from(proposals)
          .where(and(eq(proposals.offerId, offer.id), eq(proposals.status, "accepted")))
          .limit(1)
      )[0];
      if (!accepted) {
        return { error: "Impossible : aucune proposition acceptée pour cette demande.", status: 400 as const };
      }
      const locked = await tx
        .update(offers)
        .set({ status: "completed" })
        .where(and(eq(offers.id, offer.id), eq(offers.status, "pending_validation")))
        .returning({ id: offers.id });
      if (locked.length === 0) {
        return { error: "Prestation déjà validée ou modifiée concurremment.", status: 409 as const };
      }
      await tx
        .update(artisanProfiles)
        .set({ completedJobs: sql`${artisanProfiles.completedJobs} + 1` })
        .where(eq(artisanProfiles.userId, accepted.artisanId));
      return { error: null as null, accepted };
    });
    if (txResult.error !== null || !txResult.accepted) {
      return Response.json({ error: txResult.error }, { status: txResult.status });
    }
    await notify(txResult.accepted.artisanId, "completed", `La prestation « ${offer.title} » est terminée. Merci !`, "/artisan");
    await notify(me.id, "review", `La prestation « ${offer.title} » est terminée. Pensez à noter l'artisan.`, "/client/offres");
    return Response.json({ ok: true });
  }

  if (next === "cancelled") {
    await db
      .update(offers)
      .set({ status: "cancelled" })
      .where(and(eq(offers.id, offer.id), eq(offers.status, offer.status)));
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Action invalide" }, { status: 400 });
}
