"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { LocationBar } from "@/components/LocationBar";
import { CategoryIcon, Empty, SkeletonList } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import { CATEGORIES, RADII } from "@/lib/constants";
import { getStoredLocation, LOCATION_EVENT, type StoredLocation } from "@/lib/location";
import type { ArtisanListItem } from "@/lib/types";
import { MapPin, Search, X } from "lucide-react";

export default function RecherchePage() {
  return (
    <AppShell space="client" title="Recherche">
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
  const [sort, setSort] = useState<"distance" | "rating">("distance");
  const initPos = typeof window !== "undefined" ? getStoredLocation() : null;
  const initQs = initPos
    ? new URLSearchParams({
        radius: "25",
        sort: "distance",
        lat: String(initPos.lat),
        lng: String(initPos.lng),
        ...(initialQ ? { q: initialQ } : {}),
        ...(initialCat && initialCat !== "Tous" ? { category: initialCat } : {}),
      }).toString()
    : null;
  const initArt = initQs ? peekApi<{ artisans: ArtisanListItem[] }>(`/api/artisans?${initQs}`) : null;
  const [artisans, setArtisans] = useState<ArtisanListItem[]>(() => initArt?.artisans ?? []);
  const [loading, setLoading] = useState(() => Boolean(initPos && !initArt));
  const [loadError, setLoadError] = useState("");
  const [pos, setPos] = useState<StoredLocation | null>(() => initPos);
  const [posReady, setPosReady] = useState(() => typeof window !== "undefined");
  const reqIdRef = useRef(0);

  useEffect(() => {
    setQ(initialQ);
    setDebouncedQ(initialQ);
  }, [initialQ]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 280);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const sync = () => {
      setPos(getStoredLocation());
      setPosReady(true);
    };
    sync();
    window.addEventListener(LOCATION_EVENT, sync);
    return () => window.removeEventListener(LOCATION_EVENT, sync);
  }, []);

  const load = useCallback(async () => {
    if (!posReady) return;
    const reqId = ++reqIdRef.current;
    if (!pos) {
      setArtisans([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams({
        radius: String(radius),
        lat: String(pos.lat),
        lng: String(pos.lng),
        sort,
      });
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
  }, [debouncedQ, category, radius, sort, pos, posReady]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="soft-card p-4 sm:p-5">
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            aria-label="Rechercher un jobeur ou un service"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-11 text-sm text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100"
            placeholder="Rechercher (nom, activité, compétence…)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => {
                setQ("");
                setDebouncedQ("");
              }}
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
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
                className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-transform active:scale-95 ${
                  category === c
                    ? "bg-client-600 text-white shadow-xs"
                    : "border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {c !== "Tous" && <CategoryIcon category={c} size={13} />}
                {c}
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" />
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-1">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={radius === r}
                onClick={() => setRadius(r)}
                className={`min-h-10 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  radius === r ? "bg-client-600 text-white shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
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
                className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  sort === val ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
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
          <button type="button" onClick={load} className="min-h-9 rounded-xl bg-white px-3 py-1 font-bold text-red-700 ring-1 ring-red-200">
            Réessayer
          </button>
        </div>
      )}

      <p className="text-xs font-bold text-slate-500 sm:text-sm">
        {loading
          ? "Recherche en cours…"
          : !pos
            ? "Sélectionnez votre position ou ville pour afficher les profils à proximité"
            : `${artisans.length} jobeur${artisans.length > 1 ? "s" : ""} trouvé${artisans.length > 1 ? "s" : ""} dans un rayon de ${radius} km`}
      </p>

      {loading ? (
        <SkeletonList count={4} />
      ) : !pos ? (
        <Empty
          icon={MapPin}
          tone="client"
          title="Définissez votre zone"
          text="Activez votre position GPS ou saisissez votre ville ci-dessus pour afficher les jobeurs autour de vous."
        />
      ) : artisans.length === 0 ? (
        <Empty
          icon={Search}
          tone="client"
          title="Aucun résultat"
          text="Essayez d'élargir le rayon ou de changer de catégorie."
        />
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
