"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferCard } from "@/components/cards";
import { LocationBar } from "@/components/LocationBar";
import { Badge, CategoryTile, Empty, SkeletonList } from "@/components/ui";
import { api } from "@/lib/api-client";
import { CATEGORIES, RADII } from "@/lib/constants";
import { getStoredLocation, LOCATION_EVENT, type StoredLocation } from "@/lib/location";
import type { OfferItem } from "@/lib/types";
import { Inbox, MapPin, MessageCircle, Send, Zap } from "lucide-react";

type Tab = "offres" | "candidatures";

type MyProposal = {
  id: string;
  title: string;
  category: string;
  urgent: boolean;
  offerStatus: string;
  budget: number | null;
  price: number | null;
  message: string | null;
  status: "pending" | "accepted" | "declined";
  clientId?: string;
  clientName: string;
  createdAt: string;
};

export default function ArtisanOffresPage() {
  return (
    <AppShell space="artisan" title="Missions">
      <OffresView />
    </AppShell>
  );
}

function OffresView() {
  const { refresh } = useSession();
  const [tab, setTab] = useState<Tab>("offres");
  const [radius, setRadius] = useState(25);
  const [category, setCategory] = useState("Tous");
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [proposals, setProposals] = useState<MyProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pos, setPos] = useState<StoredLocation | null>(null);
  const [posReady, setPosReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setPos(getStoredLocation());
      setPosReady(true);
    };
    sync();
    window.addEventListener(LOCATION_EVENT, sync);
    return () => window.removeEventListener(LOCATION_EVENT, sync);
  }, []);

  const loadOffers = useCallback(async () => {
    if (!posReady) return;
    if (!pos) {
      setOffers([]);
      setLoading(false);
      return;
    }
    setLoadError("");
    try {
      const params = new URLSearchParams({
        radius: String(radius),
        lat: String(pos.lat),
        lng: String(pos.lng),
      });
      if (category !== "Tous") params.set("category", category);
      const res = await api<{ offers: OfferItem[] }>(`/api/offers?${params.toString()}`);
      setOffers(res.offers);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger les offres.");
    } finally {
      setLoading(false);
    }
  }, [radius, category, pos, posReady]);

  const loadProposals = useCallback(async () => {
    setLoadError("");
    try {
      const res = await api<{ proposals: MyProposal[] }>("/api/proposals");
      setProposals(res.proposals);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger vos candidatures.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      tab === "offres" ? loadOffers() : loadProposals(),
      tab === "offres" ? loadProposals() : Promise.resolve(),
    ]).then(() => refresh());
  }, [tab, loadOffers, loadProposals, refresh]);

  const pending = proposals.filter((p) => p.status === "pending").length;

  return (
    <div className="space-y-5">
      <div className="mx-auto grid max-w-xl grid-cols-2 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            ["offres", `Offres proches (${offers.length})`],
            ["candidatures", `Candidatures (${pending})`],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setTab(val)}
            className={`min-h-11 rounded-xl py-2.5 text-sm font-bold transition ${
              tab === val ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "offres" ? (
        <>
          <div className="soft-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-1">
                {RADII.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadius(r)}
                    className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      radius === r ? "bg-artisan-500 text-slate-950 shadow-xs" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {r} km
                  </button>
                ))}
              </div>
              <select
                aria-label="Filtrer par catégorie"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 outline-none focus:border-artisan-500"
              >
                <option value="Tous">Toutes catégories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <LocationBar tone="artisan" onChange={(p) => setPos(p)} />
            </div>
          </div>

          {loadError && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              {loadError}
            </p>
          )}

          {loading ? (
            <SkeletonList count={4} />
          ) : !pos ? (
            <Empty
              icon={MapPin}
              tone="artisan"
              title="Définissez votre zone"
              text="Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les demandes clients dans votre rayon."
            />
          ) : offers.length === 0 ? (
            <Empty
              icon={Inbox}
              tone="artisan"
              title="Aucune offre dans ce rayon"
              text="Élargissez le rayon de recherche pour découvrir plus de demandes."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {offers.map((o) => (
                <OfferCard
                  key={o.id}
                  offer={o}
                  artisanView
                  onChanged={() => {
                    loadOffers();
                    loadProposals();
                  }}
                />
              ))}
            </div>
          )}
        </>
      ) : loading ? (
        <SkeletonList count={4} />
      ) : proposals.length === 0 ? (
        <Empty
          icon={Send}
          tone="artisan"
          title="Aucune candidature"
          text="Postulez à des offres proches pour suivre vos réponses ici."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {proposals.map((p) => (
            <div key={p.id} className="soft-card p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                  <CategoryTile category={p.category} tone="artisan" size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-extrabold text-slate-900">{p.title}</p>
                      {p.urgent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200/80">
                          <Zap size={11} /> Urgent
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Demande de {p.clientName} · {new Date(p.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                  </div>
                </div>
                <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : "yellow"}>
                  {p.status === "accepted" ? "Acceptée" : p.status === "declined" ? "Déclinée" : "En attente"}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {p.price ? <Badge tone="yellow">{p.price} € proposés</Badge> : null}
                {p.budget ? <Badge tone="gray">Budget client : {p.budget} €</Badge> : null}
              </div>
              {p.message && <p className="mt-2.5 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">“{p.message}”</p>}
              {p.status === "accepted" && p.clientId && (
                <Link
                  href={`/messagerie?with=${encodeURIComponent(p.clientId)}`}
                  className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition-transform active:scale-[0.98]"
                >
                  <MessageCircle size={15} /> Discuter avec {p.clientName}
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
