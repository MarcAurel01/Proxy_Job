"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferCard } from "@/components/cards";
import { Empty, Spinner, Badge } from "@/components/ui";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES, RADII, emojiFor } from "@/lib/constants";
import { getStoredLocation } from "@/lib/location";
import type { OfferItem } from "@/lib/types";
import { Zap } from "lucide-react";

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
  clientName: string;
  createdAt: string;
};

export default function ArtisanOffresPage() {
  return (
    <AppShell space="artisan" title="Offres">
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

  const loadOffers = useCallback(async () => {
    const { lat, lng } = getStoredLocation();
    const params = new URLSearchParams({ radius: String(radius), lat: String(lat), lng: String(lng) });
    if (category !== "Tous") params.set("category", category);
    const res = await api<{ offers: OfferItem[] }>(`/api/offers?${params.toString()}`);
    setOffers(res.offers);
    setLoading(false);
  }, [radius, category]);

  const loadProposals = useCallback(async () => {
    const res = await api<{ proposals: MyProposal[] }>("/api/proposals");
    setProposals(res.proposals);
    setLoading(false);
  }, []);

  const fetchData = useRef<(t: Tab) => void>(() => {});
  useEffect(() => {
    fetchData.current = (t: Tab) => {
      (t === "offres" ? loadOffers() : loadProposals()).then(() => refresh());
    };
    fetchData.current(tab);
  }, [tab]);

  const pending = proposals.filter((p) => p.status === "pending").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 rounded-2xl bg-gray-100 p-1">
        {(
          [
            ["offres", `Offres proches (${offers.length})`],
            ["candidatures", `Candidatures (${pending})`],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            onClick={() => setTab(val)}
            className={`rounded-xl py-2.5 text-sm font-bold transition ${
              tab === val ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "offres" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1">
              {RADII.map((r) => (
                <button
                  key={r}
                  onClick={() => setRadius(r)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    radius === r ? "bg-artisan-500 text-gray-900" : "text-gray-500"
                  }`}
                >
                  {r} km
                </button>
              ))}
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-600 outline-none"
            >
              <option value="Tous">Toutes catégories</option>
              {CATEGORIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <Spinner />
          ) : offers.length === 0 ? (
            <Empty
              icon="📭"
              title="Aucune offre dans ce rayon"
              text="Élargissez le rayon de recherche pour voir plus de demandes."
            />
          ) : (
            <div className="space-y-3">
              {offers.map((o) => (
                <OfferCard key={o.id} offer={o} artisanView onChanged={loadOffers} />
              ))}
            </div>
          )}
        </>
      ) : loading ? (
        <Spinner />
      ) : proposals.length === 0 ? (
        <Empty icon="📨" title="Aucune candidature" text="Postulez à des offres proches pour apparaître ici." />
      ) : (
        <div className="space-y-3">
          {proposals.map((p) => (
            <div key={p.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{emojiFor(p.category)}</span>
                    <p className="font-bold text-gray-900">{p.title}</p>
                    {p.urgent && (
                      <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                        <Zap size={11} /> Urgent
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    Demande de {p.clientName} · {new Date(p.createdAt).toLocaleDateString("fr-FR")}
                  </p>
                </div>
                <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : "yellow"}>
                  {p.status === "accepted" ? "Acceptée 🎉" : p.status === "declined" ? "Déclinée" : "En attente"}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {p.price ? <Badge tone="yellow">{p.price} € proposés</Badge> : null}
                {p.budget ? <Badge tone="gray">Budget client : {p.budget} €</Badge> : null}
              </div>
              {p.message && <p className="mt-2 rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">“{p.message}”</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
