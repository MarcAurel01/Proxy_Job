"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferCard } from "@/components/cards";
import { LocationBar } from "@/components/LocationBar";
import { OfferLifecycleStepper } from "@/components/OfferLifecycleStepper";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { RadiusSlider } from "@/components/RadiusSlider";
import { Badge, CategoryTile, Empty, SkeletonList } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import { CATEGORIES } from "@/lib/constants";
import { formatMoney } from "@/lib/currency";
import { useCurrency } from "@/lib/use-currency";
import { getStoredLocation, LOCATION_EVENT, type StoredLocation } from "@/lib/location";
import type { OfferItem, OfferStatus } from "@/lib/types";
import { Inbox, MapPin, MessageCircle, Send, Zap } from "lucide-react";

type Tab = "offres" | "candidatures";

type MyProposal = {
  id: string;
  offerId: string;
  title: string;
  category: string;
  urgent: boolean;
  offerStatus: OfferStatus;
  issueReason?: string | null;
  acceptedArtisanId?: string | null;
  acceptedArtisanProxyjobId?: string | null;
  budget: number | null;
  price: number | null;
  message: string | null;
  status: "pending" | "accepted" | "declined";
  clientId?: string;
  clientName: string;
  clientProxyjobId?: string | null;
  createdAt: string;
};

export default function ArtisanOffresPage() {
  return (
    <AppShell space="artisan" title="Missions">
      <Suspense fallback={<SkeletonList count={4} />}>
        <OffresView />
      </Suspense>
    </AppShell>
  );
}

function OffresView() {
  const { me, refresh } = useSession();
  const currency = useCurrency();
  const searchParams = useSearchParams();
  const targetOfferId = searchParams.get("offerId") || "";
  const initPos = typeof window !== "undefined" ? getStoredLocation() : null;
  const initOffers = initPos
    ? peekApi<{ offers: OfferItem[] }>(`/api/offers?radius=25&lat=${initPos.lat}&lng=${initPos.lng}`)
    : null;
  const initProps = peekApi<{ proposals: MyProposal[] }>("/api/proposals");
  const [tab, setTab] = useState<Tab>("offres");
  const [radius, setRadius] = useState(25);
  const [debouncedRadius, setDebouncedRadius] = useState(25);
  const [category, setCategory] = useState("Tous");
  const [offers, setOffers] = useState<OfferItem[]>(() => initOffers?.offers ?? []);
  const [proposals, setProposals] = useState<MyProposal[]>(() => initProps?.proposals ?? []);
  const [loading, setLoading] = useState(() => !(initProps && (!initPos || initOffers)));
  const [loadError, setLoadError] = useState("");
  const [pos, setPos] = useState<StoredLocation | null>(null);
  const [posReady, setPosReady] = useState(false);
  const offersReqIdRef = useRef(0);
  const proposalsReqIdRef = useRef(0);

  useEffect(() => {
    const sync = () => {
      setPos(getStoredLocation());
      setPosReady(true);
    };
    sync();
    window.addEventListener(LOCATION_EVENT, sync);
    return () => window.removeEventListener(LOCATION_EVENT, sync);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedRadius(radius), 180);
    return () => window.clearTimeout(t);
  }, [radius]);

  const loadOffers = useCallback(async () => {
    if (!posReady) return;
    const reqId = ++offersReqIdRef.current;
    if (!pos) {
      setOffers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams({
        radius: String(debouncedRadius),
        lat: String(pos.lat),
        lng: String(pos.lng),
      });
      if (category !== "Tous") params.set("category", category);
      const res = await api<{ offers: OfferItem[] }>(`/api/offers?${params.toString()}`);
      if (reqId === offersReqIdRef.current) {
        setOffers(res.offers);
      }
    } catch (e) {
      if (reqId === offersReqIdRef.current) {
        setLoadError((e as Error).message || "Impossible de charger les offres.");
      }
    } finally {
      if (reqId === offersReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [debouncedRadius, category, pos, posReady]);

  const loadProposals = useCallback(async (): Promise<boolean> => {
    const reqId = ++proposalsReqIdRef.current;
    try {
      const res = await api<{ proposals: MyProposal[] }>("/api/proposals");
      if (reqId === proposalsReqIdRef.current) {
        setProposals(res.proposals);
      }
      return true;
    } catch (e) {
      if (reqId === proposalsReqIdRef.current) {
        setLoadError((e as Error).message || "Impossible de charger vos candidatures.");
      }
      return false;
    }
  }, []);

  const proposalsLoadedRef = useRef(false);
  const didMountRefreshRef = useRef(false);

  useEffect(() => {
    if (!didMountRefreshRef.current) {
      didMountRefreshRef.current = true;
      void refresh();
    }
  }, [refresh]);

  useEffect(() => {
    let active = true;
    setLoadError("");
    const tasks: Promise<unknown>[] = [];
    if (tab === "offres") {
      tasks.push(loadOffers());
    }
    if (tab === "candidatures" || !proposalsLoadedRef.current) {
      if (tab === "candidatures" && !proposalsLoadedRef.current) setLoading(true);
      tasks.push(
        loadProposals().then((ok) => {
          if (ok) proposalsLoadedRef.current = true;
        })
      );
    }
    Promise.all(tasks).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tab, loadOffers, loadProposals]);

  const pending = proposals.filter((p) => p.status === "pending").length;

  return (
    <div className="space-y-5">
      <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Missions et candidatures</h1>
      <div role="tablist" aria-label="Missions et candidatures" className="soft-card mx-auto grid max-w-xl grid-cols-2 bg-slate-100/90 p-1.5">
        {(
          [
            ["offres", `Demandes proches (${offers.length})`],
            ["candidatures", `Candidatures (${pending})`],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            role="tab"
            type="button"
            aria-selected={tab === val}
            onClick={() => setTab(val)}
            className={`min-h-11 rounded-2xl px-2 py-2.5 text-xs font-semibold transition-[color,background-color,box-shadow] duration-200 ease-in-out active:scale-95 sm:text-sm ${
              tab === val ? "bg-white text-slate-900 shadow-sm ring-1 ring-artisan-300/80" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadError("");
              setLoading(true);
              if (tab === "offres") {
                void loadOffers().finally(() => setLoading(false));
              } else {
                void loadProposals().then((ok) => {
                  if (ok) proposalsLoadedRef.current = true;
                }).finally(() => setLoading(false));
              }
            }}
            className="pj-btn min-h-11 rounded-xl bg-white px-3.5 py-1.5 font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50/40"
          >
            Réessayer
          </button>
        </div>
      )}

      {tab === "offres" ? (
        <>
          <div className="soft-card space-y-3 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <RadiusSlider value={radius} onChange={setRadius} tone="artisan" />
              </div>
              <select
                aria-label="Filtrer par catégorie"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-base font-semibold text-slate-700 outline-none focus:border-artisan-500 focus:ring-2 focus:ring-artisan-100 sm:text-xs"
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
              <LocationBar tone="artisan" />
            </div>
          </div>

          {loading ? (
            <SkeletonList count={4} />
          ) : !pos ? (
            <Empty
              icon={MapPin}
              tone="artisan"
              title="Définissez votre zone"
              text="Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les demandes clients dans votre rayon."
            />
          ) : loadError && offers.length === 0 ? (
            <Empty
              icon={Inbox}
              tone="artisan"
              title="Chargement interrompu"
              text="Appuyez sur Réessayer ci-dessus pour actualiser les demandes proches."
            />
          ) : offers.length === 0 ? (
            <Empty
              icon={Inbox}
              tone="artisan"
              title="Aucune demande dans ce rayon"
              text="Élargissez le rayon de recherche pour découvrir plus de demandes."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {offers.map((o) => (
                <OfferCard
                  key={o.id}
                  offer={o}
                  artisanView
                  defaultOpen={o.id === targetOfferId}
                  onChanged={() => {
                    void loadOffers();
                    void loadProposals();
                    void refresh();
                  }}
                />
              ))}
            </div>
          )}
        </>
      ) : loading ? (
        <SkeletonList count={4} />
      ) : loadError && proposals.length === 0 ? (
        <Empty
          icon={Send}
          tone="artisan"
          title="Chargement interrompu"
          text="Appuyez sur Réessayer ci-dessus pour actualiser vos candidatures."
        />
      ) : proposals.length === 0 ? (
        <Empty
          icon={Send}
          tone="artisan"
          title="Aucune candidature"
          text="Postulez à des demandes proches pour suivre vos réponses ici."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {proposals.map((p) => (
            <div key={p.id} className="soft-card-hover p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                  <CategoryTile category={p.category} tone="artisan" size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{p.title}</p>
                      {p.urgent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200/80">
                          <Zap size={11} aria-hidden="true" /> Urgent
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span>Demande de {p.clientName} · {new Date(p.createdAt).toLocaleDateString("fr-FR")}</span>
                      {p.clientProxyjobId && (
                        <ProxyJobIdBadge proxyjobId={p.clientProxyjobId} variant="inline" />
                      )}
                      {p.clientId && <PresenceBadge userId={p.clientId} />}
                    </div>
                  </div>
                </div>
                <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : "yellow"}>
                  {p.status === "accepted" ? "Acceptée" : p.status === "declined" ? "Déclinée" : "En attente"}
                </Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {p.price ? <Badge tone="yellow">{formatMoney(p.price, currency)} proposés</Badge> : null}
                {p.budget ? <Badge tone="gray">Budget client : {formatMoney(p.budget, currency)}</Badge> : null}
              </div>
              {p.message && <p className="mt-2.5 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">“{p.message}”</p>}
              {p.status === "accepted" && p.clientId && (
                <div className="mt-3 space-y-2.5">
                  <OfferLifecycleStepper
                    mission={{
                      id: p.offerId,
                      clientId: p.clientId,
                      clientName: p.clientName,
                      clientProxyjobId: p.clientProxyjobId ?? undefined,
                      title: p.title,
                      status: p.offerStatus,
                      acceptedArtisanId: p.acceptedArtisanId || me?.user?.id || null,
                      acceptedArtisanName: me?.user?.name || null,
                      acceptedArtisanProxyjobId:
                        p.acceptedArtisanProxyjobId || me?.user?.proxyjob_id || null,
                      acceptedPrice: p.price ?? null,
                      issueReason: p.issueReason || null,
                    }}
                    currentUid={me?.user?.id ?? ""}
                    compact
                    onUpdated={() => {
                      void loadProposals();
                      void refresh();
                    }}
                  />
                  <Link
                    href={`/messagerie?with=${encodeURIComponent(p.clientId)}`}
                    className="pj-btn min-h-11 w-full rounded-2xl bg-artisan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-xs hover:bg-artisan-400"
                  >
                    <MessageCircle size={15} aria-hidden="true" /> Discuter avec {p.clientName}
                  </Link>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
