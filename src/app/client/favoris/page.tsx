"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { Empty, SkeletonList } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import type { ArtisanListItem } from "@/lib/types";
import { Heart, Search } from "lucide-react";

export default function FavorisPage() {
  return (
    <AppShell space="client" title="Favoris">
      <FavorisView />
    </AppShell>
  );
}

function FavorisView() {
  const initial = peekApi<{ artisans: ArtisanListItem[] }>("/api/favorites");
  const [artisans, setArtisans] = useState<ArtisanListItem[]>(() => initial?.artisans ?? []);
  const [loading, setLoading] = useState(() => !initial);
  const [loadError, setLoadError] = useState("");
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoadError("");
    try {
      const res = await api<{ artisans: ArtisanListItem[] }>("/api/favorites");
      if (reqId !== reqIdRef.current) return;
      setArtisans(res.artisans);
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setLoadError((e as Error).message || "Impossible de charger vos favoris.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <h1 className="font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">Mes jobeurs favoris</h1>

      {loadError && (
        <div role="alert" className="animate-pj-pop flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="pj-btn min-h-11 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-50/40"
          >
            Réessayer
          </button>
        </div>
      )}

      <div className="soft-card flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-500">
            <Heart size={18} aria-hidden="true" className="fill-red-500" />
          </span>
          <div>
            <p className="font-display text-sm font-extrabold text-slate-900">
              Vos jobeurs favoris{!loading && !loadError ? ` (${artisans.length})` : ""}
            </p>
            <p className="text-xs text-slate-600">Retrouvez et recontactez vos prestataires préférés en un clic.</p>
          </div>
        </div>
        <Link
          href="/client/recherche"
          className="pj-btn min-h-11 rounded-xl bg-client-50 px-3.5 py-2 text-xs font-bold text-client-700 hover:bg-client-100"
        >
          <Search size={14} aria-hidden="true" /> Explorer plus de jobeurs
        </Link>
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : loadError && artisans.length === 0 ? (
        <Empty
          icon={Heart}
          tone="client"
          title="Chargement interrompu"
          text="Appuyez sur Réessayer ci-dessus pour actualiser vos favoris."
        />
      ) : artisans.length === 0 ? (
        <Empty
          icon={Heart}
          tone="client"
          title="Aucun favori"
          text="Sauvegardez des jobeurs depuis la recherche ou leur profil."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {artisans.map((a) => (
            <ArtisanCard
              key={a.id}
              artisan={a}
              onFavoriteChange={(id, isFav) => {
                if (!isFav) setArtisans((prev) => prev.filter((item) => item.id !== id));
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
