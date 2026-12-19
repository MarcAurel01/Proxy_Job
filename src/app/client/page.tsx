"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { ArtisanCard, OfferCard } from "@/components/cards";
import { Badge, CategoryIcon, CategoryTile, Empty, SectionTitle, SkeletonList } from "@/components/ui";
import { LocationBar } from "@/components/LocationBar";
import { api, peekApi } from "@/lib/api-client";
import { CATEGORIES } from "@/lib/constants";
import { getStoredLocation, LOCATION_EVENT } from "@/lib/location";
import type { ArtisanListItem, OfferItem } from "@/lib/types";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Heart,
  History,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";

export default function ClientHomePage() {
  return (
    <AppShell space="client" title="Accueil">
      <ClientDashboard />
    </AppShell>
  );
}

function ClientDashboard() {
  const { me } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const initPos = typeof window !== "undefined" ? getStoredLocation() : null;
  const initArt = initPos
    ? peekApi<{ artisans: ArtisanListItem[] }>(
        `/api/artisans?radius=25&sort=distance&lat=${initPos.lat}&lng=${initPos.lng}`
      )
    : null;
  const initOffers = peekApi<{ offers: OfferItem[] }>("/api/offers?mine=1");
  const [nearby, setNearby] = useState<ArtisanListItem[]>(() => initArt?.artisans.slice(0, 4) ?? []);
  const [nearbyTotal, setNearbyTotal] = useState<number>(() => initArt?.artisans.length ?? 0);
  const [hasZone, setHasZone] = useState(true);
  const [offers, setOffers] = useState<OfferItem[]>(() => initOffers?.offers ?? []);
  const [loading, setLoading] = useState(() => !(initOffers && (!initPos || initArt)));
  const [loadError, setLoadError] = useState("");
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoadError("");
    try {
      const pos = getStoredLocation();
      setHasZone(Boolean(pos));
      const [a, o] = await Promise.all([
        pos
          ? api<{ artisans: ArtisanListItem[] }>(
              `/api/artisans?radius=25&sort=distance&lat=${pos.lat}&lng=${pos.lng}`
            )
          : Promise.resolve({ artisans: [] }),
        api<{ offers: OfferItem[] }>("/api/offers?mine=1"),
      ]);
      if (reqId !== reqIdRef.current) return;
      setNearbyTotal(a.artisans.length);
      setNearby(a.artisans.slice(0, 4));
      setOffers(o.offers);
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setLoadError((e as Error).message || "Impossible de charger vos données.");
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

  const active = offers.filter(
    (o) =>
      o.status === "open" ||
      o.status === "in_progress" ||
      o.status === "pending_validation" ||
      o.status === "disputed"
  );
  const completed = offers.filter((o) => o.status === "completed");
  const quickCategories = CATEGORIES.slice(0, 6);

  return (
    <div className="space-y-7">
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

      {/* Hero Client (#1E40AF) Clean & Soft UI */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-client-600 via-client-600 to-client-800 p-5 text-white shadow-[var(--shadow-float)] sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-artisan-400/15 blur-2xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs">
            Espace Client
          </span>
          <h1 className="font-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            Bonjour {me.user.name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-client-100 sm:text-base">
            Trouvez un jobeur de confiance près de chez vous en quelques instants.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              router.push(`/client/recherche?q=${encodeURIComponent(q)}`);
            }}
            className="mt-5 flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-md transition-shadow duration-200 focus-within:ring-4 focus-within:ring-white/25"
          >
            <div className="flex flex-1 items-center gap-2.5 pl-3">
              <Search size={18} className="shrink-0 text-client-600" aria-hidden="true" />
              <input
                aria-label="Rechercher un jobeur ou un service"
                className="w-full bg-transparent py-2 text-base text-slate-900 placeholder:text-slate-500 outline-none sm:text-sm"
                placeholder="Rechercher un jobeur, un service ou un ID (PJ-…)"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <button
              type="submit"
              aria-label="Lancer la recherche"
              className="pj-btn min-h-11 rounded-xl bg-client-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-client-700 sm:px-5"
            >
              <Search size={16} aria-hidden="true" className="sm:hidden" />
              <span className="hidden sm:inline">Rechercher</span>
            </button>
          </form>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/client/offres?new=1"
              className="pj-btn min-h-12 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-client-600 hover:bg-client-50"
            >
              <Plus size={18} aria-hidden="true" /> Publier une demande
            </Link>
            <Link
              href="/client/offres?new=1&urgent=1"
              className="pj-btn min-h-12 rounded-2xl bg-artisan-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:brightness-95"
            >
              <Zap size={18} aria-hidden="true" /> Mode urgence
            </Link>
          </div>
        </div>
      </section>

      {/* Indicateurs synthèse Client */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Link href="/client/offres" className="soft-card-hover flex items-center gap-2.5 p-3.5 sm:gap-3 sm:p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600">
            <ClipboardList size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            {loading ? (
              <div className="pj-skeleton mb-1 h-6 w-10 rounded-lg" />
            ) : (
              <p className="font-display text-lg font-bold text-slate-900">{active.length}</p>
            )}
            <p className="text-[11px] font-semibold leading-tight text-slate-600 sm:text-xs">Demandes actives</p>
          </div>
        </Link>
        <Link href="/client/recherche" className="soft-card-hover flex items-center gap-2.5 p-3.5 sm:gap-3 sm:p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-artisan-100 text-amber-800">
            <Users size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            {loading ? (
              <div className="pj-skeleton mb-1 h-6 w-10 rounded-lg" />
            ) : (
              <p className="font-display text-lg font-bold text-slate-900">{nearbyTotal}</p>
            )}
            <p className="text-[11px] font-semibold leading-tight text-slate-600 sm:text-xs">Jobeurs proches</p>
          </div>
        </Link>
        <Link href="/client/favoris" className="soft-card-hover col-span-2 flex items-center gap-2.5 p-3.5 sm:col-span-1 sm:gap-3 sm:p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-500">
            <Heart size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-lg font-bold text-slate-900">{me.counts.favorites}</p>
            <p className="text-[11px] font-semibold leading-tight text-slate-600 sm:text-xs">Favoris enregistrés</p>
          </div>
        </Link>
      </section>

      {/* Catégories populaires rapides */}
      <section>
        <SectionTitle
          right={
            <Link href="/client/recherche" className="text-xs font-semibold text-client-600 hover:underline sm:text-sm">
              Toutes les catégories
            </Link>
          }
        >
          Services populaires
        </SectionTitle>
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
          {quickCategories.map((c) => (
            <Link
              key={c.name}
              href={`/client/recherche?category=${encodeURIComponent(c.name)}`}
              className="pj-interactive flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-client-200 hover:text-client-700"
            >
              <CategoryIcon category={c.name} size={15} className="text-client-600" />
              {c.name}
            </Link>
          ))}
        </div>
      </section>

      <Link
        href="/securite"
        className="pj-interactive group flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/85 px-4 py-3 text-xs font-semibold text-emerald-800 sm:text-sm"
      >
        <ShieldCheck size={18} className="shrink-0 text-emerald-600" aria-hidden="true" />
        <span className="flex-1">Consultez nos recommandations de sécurité avant toute prestation</span>
        <ArrowRight size={16} aria-hidden="true" className="shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
      </Link>

      {/* Jobeurs proches */}
      <section className="space-y-3">
        <SectionTitle
          right={
            <Link href="/client/recherche" className="inline-flex min-h-11 items-center text-xs font-semibold text-client-600 hover:underline sm:text-sm">
              Voir tout
            </Link>
          }
        >
          Jobeurs proches
        </SectionTitle>
        <div className="soft-card px-4 py-3">
          <LocationBar tone="client" />
        </div>
        {loading ? (
          <SkeletonList count={2} />
        ) : !hasZone ? (
          <Empty
            icon={MapPin}
            tone="client"
            title="Zone non définie"
            text="Activez votre position GPS ou saisissez votre ville ci-dessus pour découvrir les jobeurs près de chez vous."
          />
        ) : loadError && nearby.length === 0 ? (
          <Empty
            icon={MapPin}
            tone="client"
            title="Chargement interrompu"
            text="Impossible d'actualiser les jobeurs pour le moment. Appuyez sur Réessayer ci-dessus."
          />
        ) : nearby.length === 0 ? (
          <Empty
            icon={MapPin}
            tone="client"
            title="Aucun jobeur dans la zone"
            text="Élargissez le rayon de recherche pour découvrir des prestataires."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {nearby.map((a) => (
              <ArtisanCard key={a.id} artisan={a} compact />
            ))}
          </div>
        )}
      </section>

      {/* Demandes en cours */}
      <section>
        <SectionTitle
          right={
            <Link href="/client/offres" className="inline-flex min-h-11 items-center text-xs font-semibold text-client-600 hover:underline sm:text-sm">
              Gérer
            </Link>
          }
        >
          Demandes en cours
        </SectionTitle>
        {loading ? (
          <SkeletonList count={2} />
        ) : loadError && active.length === 0 ? (
          <Empty
            icon={ClipboardList}
            tone="client"
            title="Chargement interrompu"
            text="Vos demandes n'ont pas pu être chargées. Réessayez dans un instant."
          />
        ) : active.length === 0 ? (
          <Empty
            icon={ClipboardList}
            tone="client"
            title="Aucune demande en cours"
            text="Publiez une demande pour recevoir rapidement des propositions."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {active.slice(0, 6).map((o) => (
              <OfferCard key={o.id} offer={o} onChanged={load} />
            ))}
          </div>
        )}
      </section>

      {/* Services terminés */}
      <section>
        <SectionTitle
          right={
            completed.length > 0 ? (
              <Link href="/client/offres?tab=done" className="inline-flex min-h-11 items-center text-xs font-semibold text-client-600 hover:underline sm:text-sm">
                Historique ({completed.length})
              </Link>
            ) : undefined
          }
        >
          <span className="inline-flex items-center gap-2">
            <History size={17} className="text-slate-500" aria-hidden="true" /> Services terminés
          </span>
        </SectionTitle>
        {loading ? (
          <div role="status" aria-label="Chargement des services terminés" className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="soft-card flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="pj-skeleton h-8 w-8 shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-1.5">
                    <div className="pj-skeleton h-3.5 w-3/5 rounded-lg" />
                    <div className="pj-skeleton h-3 w-2/5 rounded-lg" />
                  </div>
                </div>
                <div className="pj-skeleton h-6 w-16 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        ) : loadError && completed.length === 0 ? (
          <Empty
            icon={CheckCircle2}
            title="Chargement interrompu"
            text="Impossible de récupérer l'historique pour le moment."
          />
        ) : completed.length === 0 ? (
          <Empty icon={CheckCircle2} title="Aucun service terminé" />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {completed.slice(0, 6).map((o) => (
              <Link
                key={o.id}
                href="/client/offres?tab=done"
                className="soft-card-hover flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <CategoryTile category={o.category} tone="neutral" size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{o.title}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(o.createdAt).toLocaleDateString("fr-FR")} · {o.category}
                    </p>
                  </div>
                </div>
                <Badge tone="green">Validée</Badge>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
