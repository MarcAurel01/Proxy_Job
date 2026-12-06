"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { ArtisanCard, OfferCard } from "@/components/cards";
import { Badge, CategoryTile, Empty, SectionTitle, SkeletonList } from "@/components/ui";
import { LocationBar } from "@/components/LocationBar";
import { api, peekApi } from "@/lib/api-client";
import { getStoredLocation, LOCATION_EVENT } from "@/lib/location";
import type { ArtisanListItem, OfferItem } from "@/lib/types";
import { CheckCircle2, ClipboardList, History, MapPin, Plus, Search, ShieldCheck, Zap } from "lucide-react";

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
  const [hasZone, setHasZone] = useState(true);
  const [offers, setOffers] = useState<OfferItem[]>(() => initOffers?.offers ?? []);
  const [loading, setLoading] = useState(() => !(initOffers && (!initPos || initArt)));
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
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
      setNearby(a.artisans.slice(0, 4));
      setOffers(o.offers);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger vos données.");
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

  const active = offers.filter(
    (o) =>
      o.status === "open" ||
      o.status === "in_progress" ||
      o.status === "pending_validation" ||
      o.status === "disputed"
  );
  const completed = offers.filter((o) => o.status === "completed");

  return (
    <div className="space-y-7">
      {loadError && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {loadError}
        </div>
      )}

      {/* Hero Client (#1E40AF) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white backdrop-blur-xs">
            Espace Client
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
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
            className="mt-5 flex items-center gap-2 rounded-2xl bg-white p-1.5 shadow-md"
          >
            <div className="flex flex-1 items-center gap-2.5 pl-3">
              <Search size={18} className="shrink-0 text-client-600" />
              <input
                aria-label="Rechercher un jobeur ou un service"
                className="w-full bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                placeholder="Rechercher un jobeur, un service…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <button
              type="submit"
              aria-label="Lancer la recherche"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-client-600 px-3.5 py-2 text-sm font-bold text-white transition-transform active:scale-95 sm:px-4"
            >
              <Search size={16} aria-hidden="true" className="sm:hidden" />
              <span className="hidden sm:inline">Rechercher</span>
            </button>
          </form>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/client/offres?new=1"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-extrabold text-client-600 shadow-sm transition-transform duration-150 active:scale-[0.98]"
            >
              <Plus size={18} /> Publier une demande
            </Link>
            <Link
              href="/client/offres?new=1&urgent=1"
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition-transform duration-150 active:scale-[0.98]"
            >
              <Zap size={18} /> Mode urgence
            </Link>
          </div>
        </div>
      </section>

      <Link
        href="/securite"
        className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/80 px-4 py-3 text-xs font-bold text-emerald-800 shadow-xs transition-transform active:scale-[0.99] sm:text-sm"
      >
        <ShieldCheck size={18} className="shrink-0 text-emerald-600" />
        <span>Consultez nos recommandations de sécurité avant toute prestation →</span>
      </Link>

      {/* Jobeurs proches */}
      <section className="space-y-3">
        <SectionTitle
          right={
            <Link href="/client/recherche" className="inline-flex min-h-10 items-center text-xs font-bold text-client-600 hover:underline sm:text-sm">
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
            <Link href="/client/offres" className="inline-flex min-h-10 items-center text-xs font-bold text-client-600 hover:underline sm:text-sm">
              Gérer
            </Link>
          }
        >
          Demandes en cours
        </SectionTitle>
        {loading ? (
          <SkeletonList count={2} />
        ) : active.length === 0 ? (
          <Empty
            icon={ClipboardList}
            tone="client"
            title="Aucune demande en cours"
            text="Publiez une demande pour recevoir rapidement des propositions."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {active.map((o) => (
              <OfferCard key={o.id} offer={o} onChanged={load} />
            ))}
          </div>
        )}
      </section>

      {/* Services terminés */}
      <section>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <History size={17} className="text-slate-400" /> Services terminés
          </span>
        </SectionTitle>
        {loading ? (
          <SkeletonList count={2} />
        ) : completed.length === 0 ? (
          <Empty icon={CheckCircle2} title="Aucun service terminé" />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {completed.map((o) => (
              <Link
                key={o.id}
                href="/client/offres?tab=done"
                className="soft-card-hover flex items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <CategoryTile category={o.category} tone="neutral" size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{o.title}</p>
                    <p className="text-xs text-slate-400">
                      {new Date(o.createdAt).toLocaleDateString("fr-FR")} · {o.category}
                    </p>
                  </div>
                </div>
                <Badge tone="gray">Terminée</Badge>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
