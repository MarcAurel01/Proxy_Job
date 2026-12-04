"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { CategoryIcon, Empty, SkeletonList } from "@/components/ui";
import { api } from "@/lib/api-client";
import { CATEGORIES, RADII } from "@/lib/constants";
import { getStoredLocation, requestLocation } from "@/lib/location";
import type { ArtisanListItem } from "@/lib/types";
import { LocateFixed, MapPin, Search } from "lucide-react";

export default function RecherchePage() {
  return (
    <AppShell space="client" title="Recherche">
      <SearchView />
    </AppShell>
  );
}

function SearchView() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("Tous");
  const [radius, setRadius] = useState(25);
  const [sort, setSort] = useState<"distance" | "rating">("distance");
  const [artisans, setArtisans] = useState<ArtisanListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [pos, setPos] = useState(() => getStoredLocation());
  const [defaultPos, setDefaultPos] = useState(true);
  const [locError, setLocError] = useState("");

  useEffect(() => {
    setDefaultPos(!Number.isFinite(Number(window.localStorage.getItem("pj_lat"))));
  }, [pos]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        radius: String(radius),
        lat: String(pos.lat),
        lng: String(pos.lng),
        sort,
      });
      if (category !== "Tous") params.set("category", category);
      if (q.trim()) params.set("q", q.trim());
      const res = await api<{ artisans: ArtisanListItem[] }>(`/api/artisans?${params.toString()}`);
      setArtisans(res.artisans);
    } finally {
      setLoading(false);
    }
  }, [q, category, radius, sort, pos]);

  useEffect(() => {
    load();
  }, [load]);

  async function useMyPosition() {
    setLocError("");
    setLocating(true);
    try {
      const p = await requestLocation();
      setPos(p);
      await api("/api/geo", { method: "POST", body: JSON.stringify(p) }).catch(() => {});
    } catch {
      setLocError("Position indisponible ou refusée par votre navigateur (Paris utilisé par défaut).");
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="soft-card p-4 sm:p-5">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            aria-label="Rechercher un artisan"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100"
            placeholder="Rechercher (nom, activité, compétence…)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className="no-scrollbar mt-3.5 flex gap-2 overflow-x-auto pb-1">
          {["Tous", ...CATEGORIES.map((c) => c.name)].map((c) => (
            <button
              key={c}
              type="button"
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

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-1">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadius(r)}
                className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  radius === r ? "bg-client-600 text-white shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={useMyPosition}
            disabled={locating}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-artisan-100 px-3.5 py-2 text-xs font-bold text-amber-900 ring-1 ring-artisan-300/70 transition-transform active:scale-95"
          >
            <LocateFixed size={14} className={locating ? "animate-spin" : ""} />
            {locating ? "Localisation…" : "Ma position"}
          </button>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MapPin size={14} className="text-client-600" />
            {defaultPos ? "Position par défaut : Paris" : "Position : ma localisation"}
          </span>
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
                onClick={() => setSort(val)}
                className={`min-h-8 rounded-full px-3 py-1 text-xs font-bold transition ${
                  sort === val ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {locError && (
        <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          {locError}
        </p>
      )}

      <p className="text-xs font-bold text-slate-500 sm:text-sm">
        {loading
          ? "Recherche en cours…"
          : `${artisans.length} jobeur${artisans.length > 1 ? "s" : ""} trouvé${artisans.length > 1 ? "s" : ""} dans un rayon de ${radius} km`}
      </p>

      {loading ? (
        <SkeletonList count={4} />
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
