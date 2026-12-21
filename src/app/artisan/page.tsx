"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { Badge, CategoryIcon, CategoryTile, SkeletonList, Stars } from "@/components/ui";
import { LocationBar } from "@/components/LocationBar";
import { api, peekApi } from "@/lib/api-client";
import { sanitizeInternalPath } from "@/lib/validation";
import { getStoredLocation, LOCATION_EVENT } from "@/lib/location";
import type { OfferItem } from "@/lib/types";
import { AlertTriangle, Briefcase, CheckCircle2, ChevronRight, Clock, Eye, Inbox, RefreshCw, Star } from "lucide-react";

type MyProposal = {
  id: string;
  title: string;
  status: "pending" | "accepted" | "declined";
  clientName: string;
  createdAt: string;
};

export default function ArtisanHomePage() {
  return (
    <AppShell space="artisan" title="Accueil">
      <ArtisanDashboard />
    </AppShell>
  );
}

function ArtisanDashboard() {
  const { me, refresh } = useSession();
  const initPos = typeof window !== "undefined" ? getStoredLocation() : null;
  const initOffers = initPos
    ? peekApi<{ offers: OfferItem[] }>(`/api/offers?radius=25&lat=${initPos.lat}&lng=${initPos.lng}`)
    : null;
  const initProps = peekApi<{ proposals: MyProposal[] }>("/api/proposals");
  const initReviews = peekApi<{ count: number; avg: number }>("/api/reviews");
  const initNotifs = peekApi<{ notifications: { id: string; content: string; link: string; read: boolean }[] }>(
    "/api/notifications"
  );
  const hasWarmCache = Boolean(initProps && initReviews && initNotifs && (!initPos || initOffers));

  const [offers, setOffers] = useState<OfferItem[]>(() => initOffers?.offers ?? []);
  const [hasZone, setHasZone] = useState(true);
  const [proposals, setProposals] = useState<MyProposal[]>(() => initProps?.proposals ?? []);
  const [reviews, setReviews] = useState<{ count: number; avg: number }>(
    () => initReviews ?? { count: 0, avg: 0 }
  );
  const [notifs, setNotifs] = useState<{ id: string; content: string; link: string; read: boolean }[]>(
    () => initNotifs?.notifications.slice(0, 3) ?? []
  );
  const [loading, setLoading] = useState(() => !hasWarmCache);
  const [loadError, setLoadError] = useState("");
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoadError("");
    try {
      const pos = getStoredLocation();
      setHasZone(Boolean(pos));
      const [o, p, r, n] = await Promise.all([
        pos
          ? api<{ offers: OfferItem[] }>(`/api/offers?radius=25&lat=${pos.lat}&lng=${pos.lng}`)
          : Promise.resolve({ offers: [] }),
        api<{ proposals: MyProposal[] }>("/api/proposals"),
        api<{ count: number; avg: number }>("/api/reviews"),
        api<{ notifications: { id: string; content: string; link: string; read: boolean }[] }>("/api/notifications"),
      ]);
      if (reqId !== reqIdRef.current) return;
      setOffers(o.offers);
      setProposals(p.proposals);
      setReviews(r);
      setNotifs(n.notifications.slice(0, 3));
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setLoadError((e as Error).message || "Impossible de charger votre tableau de bord.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    loadOnMount.current();
    const onLoc = () => loadOnMount.current();
    window.addEventListener(LOCATION_EVENT, onLoc);
    return () => {
      reqIdRef.current += 1;
      window.removeEventListener(LOCATION_EVENT, onLoc);
    };
  }, []);

  if (!me) return null;

  const profileComplete = (me.artisanProfile?.description?.length ?? 0) > 10;
  const pending = proposals.filter((p) => p.status === "pending").length;
  const stats = [
    { icon: Eye, label: "Vues profil (uniques)", value: String(me.artisanProfile?.views ?? 0), color: "bg-client-50 text-client-600" },
    { icon: CheckCircle2, label: "Prestations réalisées", value: String(me.artisanProfile?.completedJobs ?? 0), color: "bg-emerald-50 text-emerald-700" },
    { icon: Inbox, label: "Nouvelles demandes", value: String(offers.length), color: "bg-artisan-100 text-amber-900" },
    { icon: Star, label: "Note moyenne", value: `${reviews.avg.toFixed(1)} / 5 (${reviews.count})`, color: "bg-amber-50 text-amber-700" },
  ];

  return (
    <div className="space-y-6">
      {loadError && (
        <div role="alert" className="animate-pj-pop flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="pj-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100/60"
          >
            <RefreshCw size={13} aria-hidden="true" /> Réessayer
          </button>
        </div>
      )}

      {/* Hero Jobeur (#FBBF24) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-artisan-300 via-artisan-500 to-artisan-400 p-5 text-slate-950 shadow-[var(--shadow-float-artisan)] sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/35 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/10 px-3 py-1 text-xs font-semibold text-slate-950 backdrop-blur-xs">
              Espace Jobeur
            </span>
            <h1 className="font-display mt-2.5 text-2xl font-bold tracking-tight sm:text-3xl">
              Bonjour {me.user.name.split(" ")[0]}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900/80">
              {me.artisanProfile ? (
                <>
                  <CategoryIcon category={me.artisanProfile.activity} size={15} />
                  <span>{me.artisanProfile.activity} — trouvez vos prochains clients près de chez vous.</span>
                </>
              ) : (
                "Complétez votre profil professionnel pour recevoir des demandes."
              )}
            </p>
          </div>
          <Link
            href="/artisan/offres"
            className="pj-btn min-h-12 shrink-0 rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Briefcase size={17} aria-hidden="true" /> Voir les missions
          </Link>
        </div>
      </section>

      {!profileComplete && (
        <Link
          href="/artisan/profil"
          className="soft-card-hover flex items-center gap-3 border-artisan-300 bg-artisan-50/90 p-4"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950 shadow-xs">
            <AlertTriangle size={19} aria-hidden="true" />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-900">Profil professionnel à compléter</p>
            <p className="text-xs text-slate-600">Ajoutez une présentation et vos disponibilités pour être mieux mis en avant.</p>
          </div>
          <ChevronRight size={18} className="text-slate-500" aria-hidden="true" />
        </Link>
      )}

      {/* Indicateurs clés */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="soft-card-hover flex items-center gap-3.5 p-4 sm:flex-col sm:text-center">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${s.color}`}>
              <s.icon size={19} aria-hidden="true" />
            </span>
            <div>
              {loading ? (
                <div className="pj-skeleton mb-1 h-6 w-14 rounded-lg sm:mx-auto" />
              ) : (
                <p className="font-display text-lg font-bold text-slate-900">{s.value}</p>
              )}
              <p className="text-xs font-semibold text-slate-600">{s.label}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section className="soft-card p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Clock size={16} className="text-amber-700" /> Demandes à proximité
            </h2>
            <Link href="/artisan/offres" className="text-xs font-semibold text-client-600 hover:underline">
              Voir tout
            </Link>
          </div>
          <div className="mb-3.5 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
            <LocationBar tone="artisan" />
          </div>
          {loading ? (
            <SkeletonList count={2} />
          ) : !hasZone ? (
            <p className="text-sm text-slate-600">
              Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les annonces clients de votre secteur.
            </p>
          ) : loadError && offers.length === 0 ? (
            <p className="text-sm text-slate-600">Impossible d&apos;actualiser les demandes pour le moment. Appuyez sur Réessayer ci-dessus.</p>
          ) : offers.length === 0 ? (
            <p className="text-sm text-slate-600">Aucune demande pour le moment dans votre secteur.</p>
          ) : (
            <div className="space-y-2.5">
              {pending > 0 && (
                <div className="rounded-2xl border border-client-100 bg-client-50/70 p-3.5">
                  <p className="text-sm font-semibold text-client-700">
                    {pending} candidature{pending > 1 ? "s" : ""} en attente de réponse
                  </p>
                  <p className="text-xs text-client-600">Continuez à postuler pour maximiser vos missions.</p>
                </div>
              )}
              {offers.slice(0, 4).map((o) => (
                <Link
                  key={o.id}
                  href={`/artisan/offres?offerId=${encodeURIComponent(o.id)}`}
                  className="pj-interactive flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 px-3.5 py-3 hover:border-artisan-300 hover:bg-white"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CategoryTile category={o.category} tone="artisan" size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{o.title}</p>
                      <p className="text-xs text-slate-500">
                        {o.city ? `${o.city} · ` : ""}par {o.clientName}
                      </p>
                    </div>
                  </div>
                  {o.urgent && <Badge tone="red">Urgent</Badge>}
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-4 lg:col-span-5">
          <section className="soft-card p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Star size={16} aria-hidden="true" className="fill-artisan-500 text-artisan-600" /> Avis récents
            </h2>
            {reviews.count === 0 ? (
              <p className="text-sm text-slate-600">Aucun avis pour l&apos;instant.</p>
            ) : (
              <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <Stars value={reviews.avg} /> {reviews.avg.toFixed(1)}/5 — {reviews.count} avis reçus
              </p>
            )}
            <Link
              href="/artisan/profil"
              className="pj-btn mt-4 min-h-11 w-full rounded-2xl bg-artisan-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-artisan-400"
            >
              <Briefcase size={16} aria-hidden="true" /> Gérer mon profil &amp; portfolio
            </Link>
          </section>

          <section className="soft-card p-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Dernières notifications</h2>
              <Link href="/notifications" className="text-xs font-bold text-client-600 hover:underline">
                Voir tout
              </Link>
            </div>
            {notifs.length === 0 ? (
              <p className="text-xs text-slate-600">Aucune notification récente.</p>
            ) : (
              <div className="space-y-2">
                {notifs.map((n) => (
                  <Link
                    key={n.id}
                    href={sanitizeInternalPath(n.link, "/notifications")}
                    className="pj-interactive block rounded-2xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-600 hover:bg-white"
                  >
                    {n.content}
                  </Link>
                ))}
              </div>
            )}
          </section>

          <button
            type="button"
            onClick={() => {
              refresh();
              load();
            }}
            className="pj-btn min-h-11 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" /> Actualiser
          </button>
        </div>
      </div>
    </div>
  );
}
