"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { Empty, SkeletonList } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import type { ArtisanListItem } from "@/lib/types";
import { Heart } from "lucide-react";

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

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await api<{ artisans: ArtisanListItem[] }>("/api/favorites");
      setArtisans(res.artisans);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger vos favoris.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    loadOnMount.current();
  }, []);

  if (loading) return <SkeletonList count={4} />;

  return (
    <div className="space-y-4">
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          <span>{loadError}</span>
          <button type="button" onClick={load} className="min-h-10 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-200">
            Réessayer
          </button>
        </div>
      )}
      <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
        <Heart size={16} aria-hidden="true" className="fill-red-500 text-red-500" />
        Vos jobeurs favoris — retrouvez-les en un instant.
      </p>
      {artisans.length === 0 ? (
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
