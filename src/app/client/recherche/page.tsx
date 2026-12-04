"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { Empty, SkeletonList } from "@/components/ui";
import { api } from "@/lib/api-client";
import { CATEGORIES, RADII } from "@/lib/constants";
import { getStoredLocation, requestLocation } from "@/lib/location";
import type { ArtisanListItem } from "@/lib/types";
import { LocateFixed, MapPin } from "lucide-react";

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
    setLoading(false);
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
    <div className="space-y-4">
      <div>
        <input
          aria-label="Rechercher un artisan"
          className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm outline-none focus:border-client-500"
          placeholder="🔍 Rechercher (nom, activité, compétence…)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar">
        {["Tous", ...CATEGORIES.map((c) => c.name)].map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition ${
              category === c ? "bg-client-600 text-white shadow" : "border border-gray-200 bg-white text-gray-600"
            }`}
          >
            {c === "Tous" ? "Tous" : `${CATEGORIES.find((x) => x.name === c)?.emoji} ${c}`}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1">
          {RADII.map((r) => (
            <button
              key={r}
              onClick={() => setRadius(r)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                radius === r ? "bg-client-600 text-white" : "text-gray-500"
              }`}
            >
              {r} km
            </button>
          ))}
        </div>
        <button
          onClick={useMyPosition}
          disabled={locating}
          className="flex items-center gap-1.5 rounded-xl bg-artisan-100 px-3 py-2 text-xs font-bold text-artisan-600 transition active:scale-95"
        >
          <LocateFixed size={14} className={locating ? "animate-spin" : ""} />
          {locating ? "Localisation…" : "Ma position"}
        </button>
      </div>

      <div className="flex items-center justify-between text-xs text-gray-400">
        <span className="flex items-center gap-1">
          <MapPin size={13} className="text-client-500" />
          {defaultPos ? "Position par défaut : Paris" : "Position : ma localisation"}
        </span>
        <div className="flex gap-1">
          {(
            [
              ["distance", "Distance"],
              ["rating", "Note"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setSort(val)}
              className={`rounded-full px-2.5 py-1 font-bold ${sort === val ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {locError && (
        <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          {locError}
        </p>
      )}

      <p className="text-xs font-semibold text-gray-500">
        {loading ? "Recherche…" : `${artisans.length} artisan${artisans.length > 1 ? "s" : ""} trouvé${artisans.length > 1 ? "s" : ""} dans un rayon de ${radius} km`}
      </p>

      {loading ? (
        <SkeletonList />
      ) : artisans.length === 0 ? (
        <Empty
          icon="🔎"
          title="Aucun résultat"
          text="Essayez d'élargir le rayon ou de changer de catégorie."
        />
      ) : (
        <div className="space-y-3">
          {artisans.map((a) => (
            <ArtisanCard key={a.id} artisan={a} />
          ))}
        </div>
      )}
    </div>
  );
}
