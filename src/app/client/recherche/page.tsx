"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { LocationBar } from "@/components/LocationBar";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import { RadiusSlider } from "@/components/RadiusSlider";
import { CategoryIcon, Empty, SkeletonList } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import { CATEGORIES } from "@/lib/constants";
import { getStoredLocation, LOCATION_EVENT, type StoredLocation } from "@/lib/location";
import { isProxyjobIdSearchQuery, normalizeProxyjobIdSearch } from "@/lib/proxyjob-id";
import type { ArtisanListItem } from "@/lib/types";
import { MapPin, Search, X } from "lucide-react";

export default function RecherchePage() {
  return (
    <AppShell space="client" hideHeader title="Recherche">
      <Suspense fallback={<SkeletonList count={4} />}>
        <SearchView />
      </Suspense>
    </AppShell>
  );
}

function SearchView() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const initialCat = searchParams.get("category") ?? "Tous";
  const [q, setQ] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [category, setCategory] = useState(initialCat);
  const [radius, setRadius] = useState(25);
  const [debouncedRadius, setDebouncedRadius] = useState(25);
  const [sort, setSort] = useState<"distance" | "rating">("distance");
  const [artisans, setArtisans] = useState<ArtisanListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pos, setPos] = useState<StoredLocation | null>(null);
  const [posReady, setPosReady] = useState(false);
  const reqIdRef = useRef(0);
  const filtersRef = useRef({ radius, sort, q, category });

  useEffect(() => {
    filtersRef.current = { radius, sort, q, category };
  }, [radius, sort, q, category]);

  useEffect(() => {
    setQ(initialQ);
    setDebouncedQ(initialQ);
  }, [initialQ]);

  useEffect(() => {
    setCategory(initialCat);
  }, [initialCat]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 280);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedRadius(radius), 180);
    return () => window.clearTimeout(t);
  }, [radius]);

  useEffect(() => {
    const sync = () => {
      const nextPos = getStoredLocation();
      setPos(nextPos);
      setPosReady(true);
      if (nextPos) {
        const f = filtersRef.current;
        const qs = new URLSearchParams({
          radius: String(f.radius),
          sort: f.sort,
          lat: String(nextPos.lat),
          lng: String(nextPos.lng),
          ...(f.q.trim() ? { q: f.q.trim() } : {}),
          ...(f.category !== "Tous" ? { category: f.category } : {}),
        }).toString();
        const cached = peekApi<{ artisans: ArtisanListItem[] }>(`/api/artisans?${qs}`);
        if (cached) {
          setArtisans(cached.artisans);
          setLoading(false);
        }
      }
    };
    sync();
    window.addEventListener(LOCATION_EVENT, sync);
    return () => window.removeEventListener(LOCATION_EVENT, sync);
  }, []);

  const isIdSearch = isProxyjobIdSearchQuery(debouncedQ);
  const normalizedIdSearch = normalizeProxyjobIdSearch(debouncedQ);
  const searchSuggestions = Array.from(
    new Set([
      ...CATEGORIES.filter((c) => c.name !== "Autres").map((c) => c.name),
      ...artisans.map((a) => a.activity).filter(Boolean),
      ...artisans.flatMap((a) => a.skills ?? []).filter(Boolean),
    ])
  ).slice(0, 40);

  const load = useCallback(async () => {
    if (!posReady) return;
    const reqId = ++reqIdRef.current;
    if (!pos && !isIdSearch) {
      setArtisans([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams({
        radius: String(debouncedRadius),
        sort,
      });
      if (pos) {
        params.set("lat", String(pos.lat));
        params.set("lng", String(pos.lng));
      }
      if (category !== "Tous") params.set("category", category);
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      const res = await api<{ artisans: ArtisanListItem[] }>(`/api/artisans?${params.toString()}`);
      if (reqId === reqIdRef.current) {
        setArtisans(res.artisans);
      }
    } catch (e) {
      if (reqId === reqIdRef.current) {
        setLoadError((e as Error).message || "Impossible de charger les jobeurs à proximité.");
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [debouncedQ, isIdSearch, category, debouncedRadius, sort, pos, posReady]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeroHeader
        title="Rechercher un jobeur"
        subtitle="Trouvez par nom, métier, activité personnalisée, compétence ou ID PJ-…"
        icon={Search}
        tone="client"
        badge={
          !loading && (pos || isIdSearch) && !(loadError && artisans.length === 0) ? (
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/25 tabular-nums">
              {artisans.length}
            </span>
          ) : null
        }
      />
      <div className="soft-card p-4 sm:p-5">
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            list="artisans-search-suggestions"
            aria-label="Rechercher un jobeur ou un service"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-12 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100 sm:text-sm"
            placeholder="Rechercher (nom, activité, compétence, ID PJ-…)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <datalist id="artisans-search-suggestions">
            {searchSuggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {q && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => {
                setQ("");
                setDebouncedQ("");
              }}
              className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 active:scale-90"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="relative mt-3.5">
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 pr-6">
            {["Tous", ...CATEGORIES.map((c) => c.name)].map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`pj-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold ${
                  category === c
                    ? "bg-client-600 text-white shadow-sm"
                    : "border border-slate-200/80 bg-white text-slate-600 hover:border-client-200 hover:bg-slate-50"
                }`}
              >
                {c !== "Tous" && <CategoryIcon category={c} size={13} />}
                {c}
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" />
        </div>

        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <RadiusSlider value={radius} onChange={setRadius} tone="client" />
          </div>
          <div className="flex shrink-0 gap-1.5">
            {(
              [
                ["distance", "Distance"],
                ["rating", "Note"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={sort === val}
                onClick={() => setSort(val)}
                className={`pj-interactive min-h-11 rounded-full px-4 py-2 text-xs font-semibold ${
                  sort === val ? "bg-slate-900 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5 border-t border-slate-100 pt-3">
          <LocationBar tone="client" />
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="pj-btn min-h-11 rounded-xl bg-white px-3.5 py-1.5 font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50/40"
          >
            Réessayer
          </button>
        </div>
      )}

      <p className="text-xs font-semibold text-slate-600 sm:text-sm">
        {loading
          ? "Recherche en cours…"
          : loadError && artisans.length === 0
            ? "Impossible de charger les résultats pour le moment."
            : isIdSearch
              ? `${artisans.length} jobeur${artisans.length > 1 ? "s" : ""} trouvé${artisans.length > 1 ? "s" : ""} pour l'identifiant ${normalizedIdSearch ?? debouncedQ.trim()}`
              : !pos
                ? "Sélectionnez votre position ou ville pour afficher les profils à proximité"
                : `${artisans.length} jobeur${artisans.length > 1 ? "s" : ""} trouvé${artisans.length > 1 ? "s" : ""} dans un rayon de ${debouncedRadius} km`}
      </p>

      {loading ? (
        <SkeletonList count={4} />
      ) : !pos && !isIdSearch ? (
        <Empty
          icon={MapPin}
          tone="client"
          title="Définissez votre zone"
          text="Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les jobeurs autour de vous, ou recherchez directement un identifiant PJ-XXXXXXXX."
        />
      ) : loadError && artisans.length === 0 ? (
        <Empty
          icon={MapPin}
          tone="client"
          title="Chargement interrompu"
          text="Appuyez sur Réessayer ci-dessus pour relancer la recherche."
        />
      ) : artisans.length === 0 ? (
        <div className="space-y-3">
          <Empty
            icon={Search}
            tone="client"
            title="Aucun résultat"
            text={
              isIdSearch
                ? "Aucun jobeur trouvé pour cet identifiant ProxyJob. Vérifiez les 8 chiffres ou sélectionnez la catégorie « Tous »."
                : "Essayez d'élargir le rayon ou de rechercher dans « Tous » pour inclure les activités personnalisées et compétences."
            }
          />
          <div className="flex flex-wrap justify-center gap-2">
            {category !== "Tous" && (
              <button
                type="button"
                onClick={() => setCategory("Tous")}
                className="pj-btn min-h-11 rounded-2xl bg-white px-4 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                Rechercher dans « Tous »
              </button>
            )}
            {!isIdSearch && debouncedRadius < 150 && (
              <button
                type="button"
                onClick={() => {
                  setRadius(150);
                  setDebouncedRadius(150);
                }}
                className="pj-btn min-h-11 rounded-2xl bg-client-600 px-4 py-2 text-xs font-semibold text-white hover:bg-client-700"
              >
                Élargir à 150 km
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {artisans.map((a) => (
            <ArtisanCard key={a.id} artisan={a} />
          ))}
        </div>
      )}
    </div>
  );
}
