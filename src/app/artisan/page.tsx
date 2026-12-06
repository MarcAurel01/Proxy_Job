"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { Badge, CategoryIcon, CategoryTile, SkeletonList, Stars } from "@/components/ui";
import { LocationBar } from "@/components/LocationBar";
import { api, peekApi } from "@/lib/api-client";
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

  const load = useCallback(async () => {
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
      setOffers(o.offers);
      setProposals(p.proposals);
      setReviews(r);
      setNotifs(n.notifications.slice(0, 3));
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger votre tableau de bord.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    loadOnMount.current();
    const onLoc = () => loadOnMount.current();
    window.addEventListener(LOCATION_EVENT, onLoc);
    return () => window.removeEventListener(LOCATION_EVENT, onLoc);
  }, []);

  if (!me) return null;

  const profileComplete = (me.artisanProfile?.description?.length ?? 0) > 10;
  const pending = proposals.filter((p) => p.status === "pending").length;
  const stats = [
    { icon: Eye, label: "Vues profil", value: String(me.artisanProfile?.views ?? 0), color: "bg-client-50 text-client-600" },
    { icon: CheckCircle2, label: "Prestations réalisées", value: String(me.artisanProfile?.completedJobs ?? 0), color: "bg-emerald-50 text-emerald-700" },
    { icon: Inbox, label: "Nouvelles demandes", value: String(offers.length), color: "bg-artisan-100 text-amber-900" },
    { icon: Star, label: "Note moyenne", value: `${reviews.avg.toFixed(1)} / 5 (${reviews.count})`, color: "bg-amber-50 text-amber-700" },
  ];

  return (
    <div className="space-y-6">
      {loadError && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {loadError}
        </div>
      )}

      {/* Hero Jobeur (#FBBF24) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-artisan-300 via-artisan-500 to-amber-400 p-5 text-slate-950 shadow-md sm:p-7">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/30 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/10 px-3 py-1 text-xs font-extrabold text-slate-950">
              Espace Jobeur
            </span>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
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
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-slate-950 px-5 py-3 text-sm font-bold text-white shadow-sm transition-transform active:scale-95"
          >
            <Briefcase size={17} /> Voir les missions
          </Link>
        </div>
      </section>

      {!profileComplete && (
        <Link
          href="/artisan/profil"
          className="flex items-center gap-3 rounded-2xl border border-artisan-300 bg-artisan-50 p-4 shadow-xs transition-transform active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950">
            <AlertTriangle size={19} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-extrabold text-slate-900">Profil professionnel à compléter</p>
            <p className="text-xs text-slate-600">Ajoutez une présentation et vos disponibilités pour être mieux mis en avant.</p>
          </div>
          <ChevronRight size={18} className="text-slate-500" />
        </Link>
      )}

      {/* Indicateurs clés */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="soft-card flex items-center gap-3.5 p-4 sm:flex-col sm:text-center">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${s.color}`}>
              <s.icon size={19} />
            </span>
            <div>
              <p className="text-lg font-extrabold text-slate-900">{s.value}</p>
              <p className="text-xs font-semibold text-slate-400">{s.label}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section className="soft-card p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Clock size={16} className="text-amber-700" /> Demandes à proximité
            </h2>
            <Link href="/artisan/offres" className="text-xs font-bold text-client-600 hover:underline">
              Voir tout
            </Link>
          </div>
          <div className="mb-3.5 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
            <LocationBar tone="artisan" />
          </div>
          {loading ? (
            <SkeletonList count={2} />
          ) : !hasZone ? (
            <p className="text-sm text-slate-500">
              Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les annonces clients de votre secteur.
            </p>
          ) : offers.length === 0 ? (
            <p className="text-sm text-slate-400">Aucune demande pour le moment dans votre secteur.</p>
          ) : (
            <div className="space-y-2.5">
              {pending > 0 && (
                <div className="rounded-2xl border border-client-100 bg-client-50/70 p-3.5">
                  <p className="text-sm font-extrabold text-client-700">
                    {pending} candidature{pending > 1 ? "s" : ""} en attente de réponse
                  </p>
                  <p className="text-xs text-client-600">Continuez à postuler pour maximiser vos missions.</p>
                </div>
              )}
              {offers.slice(0, 4).map((o) => (
                <Link
                  key={o.id}
                  href={`/artisan/offres?offerId=${encodeURIComponent(o.id)}`}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3.5 py-3 transition-transform active:scale-[0.99] hover:bg-slate-100/80"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CategoryTile category={o.category} tone="artisan" size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">{o.title}</p>
                      <p className="text-xs text-slate-400">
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
            <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Star size={16} className="fill-artisan-500 text-artisan-500" /> Avis récents
            </h2>
            {reviews.count === 0 ? (
              <p className="text-sm text-slate-400">Aucun avis pour l&apos;instant.</p>
            ) : (
              <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <Stars value={reviews.avg} /> {reviews.avg.toFixed(1)}/5 — {reviews.count} avis reçus
              </p>
            )}
            <Link
              href="/artisan/profil"
              className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-xs transition-transform active:scale-95"
            >
              <Briefcase size={16} /> Gérer mon profil & portfolio
            </Link>
          </section>

          {notifs.length > 0 && (
            <section className="soft-card p-5">
              <h2 className="mb-2.5 text-sm font-extrabold text-slate-900">Dernières notifications</h2>
              <div className="space-y-2">
                {notifs.map((n) => (
                  <Link
                    key={n.id}
                    href={n.link || "/notifications"}
                    className="block rounded-2xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 transition hover:bg-slate-100"
                  >
                    {n.content}
                  </Link>
                ))}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={() => {
              refresh();
              load();
            }}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 shadow-xs transition-transform active:scale-95"
          >
            <RefreshCw size={15} /> Actualiser
          </button>
        </div>
      </div>
    </div>
  );
}
