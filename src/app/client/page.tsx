"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { ArtisanCard, OfferCard } from "@/components/cards";
import { Empty, SectionTitle, Spinner, Badge } from "@/components/ui";
import { api } from "@/lib/api-client";
import { getStoredLocation } from "@/lib/location";
import { emojiFor } from "@/lib/constants";
import type { ArtisanListItem, OfferItem } from "@/lib/types";
import { Plus, Zap, Search, ShieldCheck, History } from "lucide-react";

export default function ClientHomePage() {
  return (
    <AppShell space="client" title="Accueil">
      <ClientDashboard />
    </AppShell>
  );
}

function ClientDashboard() {
  const { me, refresh } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [nearby, setNearby] = useState<ArtisanListItem[]>([]);
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const { lat, lng } = getStoredLocation();
      const [a, o] = await Promise.all([
        api<{ artisans: ArtisanListItem[] }>(`/api/artisans?radius=25&sort=distance&lat=${lat}&lng=${lng}`),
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
  }, []);

  if (loading) return <Spinner />;
  if (!me) return null;

  const active = offers.filter((o) => o.status === "open" || o.status === "in_progress");
  const completed = offers.filter((o) => o.status === "completed");

  return (
    <div className="space-y-6">
      {loadError && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {loadError}
        </div>
      )}
      <section>
        <h1 className="text-2xl font-extrabold text-gray-900">Bonjour {me.user.name.split(" ")[0]} 👋</h1>
        <p className="mt-1 text-sm text-gray-500">Trouvez un artisan de confiance près de chez vous.</p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/client/recherche?q=${encodeURIComponent(q)}`);
          }}
          className="mt-4 flex items-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-sm"
        >
          <Search size={18} className="text-gray-400" />
          <input
            className="w-full bg-transparent text-sm outline-none"
            placeholder="Rechercher un artisan, un service…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </form>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <Link
            href="/client/offres?new=1"
            className="flex items-center justify-center gap-2 rounded-2xl bg-client-600 px-4 py-3.5 text-sm font-bold text-white shadow-md transition active:scale-95"
          >
            <Plus size={17} /> Publier une demande
          </Link>
          <Link
            href="/client/offres?new=1&urgent=1"
            className="flex items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3.5 text-sm font-bold text-white shadow-md transition active:scale-95"
          >
            <Zap size={17} /> Mode urgence
          </Link>
        </div>

        <Link
          href="/securite"
          className="mt-3 flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2.5 text-xs font-semibold text-green-700"
        >
          <ShieldCheck size={15} /> Lisez nos conseils de sécurité avant toute prestation →
        </Link>
      </section>

      <section>
        <SectionTitle
          right={
            <Link href="/client/recherche" className="text-xs font-bold text-client-600">
              Voir tout
            </Link>
          }
        >
          Artisans proches
        </SectionTitle>
        {nearby.length === 0 ? (
          <Empty icon="🗺️" title="Aucun artisan dans la zone" text="Élargissez le rayon de recherche." />
        ) : (
          <div className="space-y-3">
            {nearby.map((a) => (
              <ArtisanCard key={a.id} artisan={a} compact />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          right={
            <Link href="/client/offres" className="text-xs font-bold text-client-600">
              Gérer
            </Link>
          }
        >
          Demandes en cours
        </SectionTitle>
        {active.length === 0 ? (
          <Empty icon="📝" title="Aucune demande en cours" text="Publiez une demande pour recevoir des propositions." />
        ) : (
          <div className="space-y-3">
            {active.map((o) => (
              <OfferCard key={o.id} offer={o} onChanged={load} />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle>
          <span className="flex items-center gap-1.5">
            <History size={16} className="text-gray-400" /> Services terminés
          </span>
        </SectionTitle>
        {completed.length === 0 ? (
          <Empty icon="✅" title="Aucun service terminé" />
        ) : (
          <div className="space-y-2">
            {completed.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-xl border border-gray-100 bg-white px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg">{emojiFor(o.category)}</span>
                  <div>
                    <p className="text-sm font-bold text-gray-900">{o.title}</p>
                    <p className="text-xs text-gray-400">
                      {new Date(o.createdAt).toLocaleDateString("fr-FR")} · {o.category}
                    </p>
                  </div>
                </div>
                <Badge tone="gray">Terminée</Badge>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
