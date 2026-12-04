"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import { ArtisanCard } from "@/components/cards";
import { Empty, Spinner } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { ArtisanListItem } from "@/lib/types";

export default function FavorisPage() {
  return (
    <AppShell space="client" title="Favoris">
      <FavorisView />
    </AppShell>
  );
}

function FavorisView() {
  const [artisans, setArtisans] = useState<ArtisanListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api<{ artisans: ArtisanListItem[] }>("/api/favorites");
      setArtisans(res.artisans);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    loadOnMount.current();
  }, []);

  if (loading) return <Spinner />;

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        Vos artisans favoris — retrouvez-les en un instant. ❤️
      </p>
      {artisans.length === 0 ? (
        <Empty icon="❤️" title="Aucun favori" text="Sauvegardez des artisans depuis la recherche ou leur profil." />
      ) : (
        artisans.map((a) => <ArtisanCard key={a.id} artisan={a} />)
      )}
    </div>
  );
}
