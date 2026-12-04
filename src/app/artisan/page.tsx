"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { Spinner, Stars, Badge } from "@/components/ui";
import { api } from "@/lib/api-client";
import { getStoredLocation } from "@/lib/location";
import { emojiFor } from "@/lib/constants";
import type { OfferItem } from "@/lib/types";
import { Eye, Inbox, Star, Send, ChevronRight, AlertTriangle, CheckCircle2, Clock } from "lucide-react";

type MyProposal = {
  id: string;
  title: string;
  status: "pending" | "accepted" | "declined";
  clientName: string;
  createdAt: string;
};

export default function ArtisanHomePage() {
  return (
    <AppShell space="artisan" title="Accueil">
      <ArtisanDashboard />
    </AppShell>
  );
}

function ArtisanDashboard() {
  const { me, refresh } = useSession();
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [proposals, setProposals] = useState<MyProposal[]>([]);
  const [reviews, setReviews] = useState<{ count: number; avg: number }>({ count: 0, avg: 0 });
  const [notifs, setNotifs] = useState<{ id: string; content: string; link: string; read: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const { lat, lng } = getStoredLocation();
      const [o, p, r, n] = await Promise.all([
        api<{ offers: OfferItem[] }>(`/api/offers?radius=25&lat=${lat}&lng=${lng}`),
        api<{ proposals: MyProposal[] }>("/api/proposals"),
        api<{ count: number; avg: number }>("/api/reviews"),
        api<{ notifications: { id: string; content: string; link: string; read: boolean }[] }>("/api/notifications"),
      ]);
      setOffers(o.offers);
      setProposals(p.proposals);
      setReviews(r);
      setNotifs(n.notifications.slice(0, 3));
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger votre tableau de bord.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    loadOnMount.current();
  }, []);

  if (loading || !me) return <Spinner />;

  const profileComplete = (me.artisanProfile?.description?.length ?? 0) > 10;
  const pending = proposals.filter((p) => p.status === "pending").length;
  const stats = [
    { icon: Eye, label: "Vues profil", value: me.artisanProfile?.views ?? 0, color: "bg-client-50 text-client-600" },
    { icon: Inbox, label: "Nouvelles demandes", value: offers.length, color: "bg-artisan-100 text-artisan-600" },
    { icon: Star, label: "Avis reçus", value: `${reviews.avg.toFixed(1)} ★ (${reviews.count})`, color: "bg-yellow-50 text-yellow-600" },
  ];

  return (
    <div className="space-y-6">
      {loadError && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {loadError}
        </div>
      )}
      <section>
        <h1 className="text-2xl font-extrabold text-gray-900">Bonjour {me.user.name.split(" ")[0]} 👋</h1>
        <p className="mt-1 text-sm text-gray-500">
          {me.artisanProfile
            ? `${emojiFor(me.artisanProfile.activity)} ${me.artisanProfile.activity} — trouvez vos prochains clients.`
            : "Complétez votre profil professionnel pour recevoir des demandes."}
        </p>
      </section>

      {!profileComplete && (
        <Link
          href="/artisan/profil"
          className="flex items-center gap-3 rounded-2xl border border-artisan-300 bg-artisan-50 p-4"
        >
          <AlertTriangle size={20} className="shrink-0 text-artisan-600" />
          <div className="flex-1">
            <p className="text-sm font-bold text-artisan-700">Profil incomplet</p>
            <p className="text-xs text-artisan-600">Ajoutez une description pour être mieux référencé.</p>
          </div>
          <ChevronRight size={18} className="text-artisan-600" />
        </Link>
      )}

      <section className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-gray-100 bg-white p-3 text-center shadow-sm">
            <span className={`mx-auto flex h-9 w-9 items-center justify-center rounded-xl ${s.color}`}>
              <s.icon size={17} />
            </span>
            <p className="mt-2 text-lg font-extrabold text-gray-900">{s.value}</p>
            <p className="text-[10px] font-semibold text-gray-400">{s.label}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
            <Clock size={15} className="text-client-600" /> Demandes en attente
          </h2>
          <Link href="/artisan/offres" className="text-xs font-bold text-client-600">
            Voir tout
          </Link>
        </div>
        {pending === 0 && offers.length === 0 ? (
          <p className="text-sm text-gray-400">Aucune demande pour le moment. Les nouvelles demandes apparaîtront ici.</p>
        ) : (
          <div className="space-y-2">
            {pending > 0 && (
              <div className="rounded-xl bg-client-50 p-3">
                <p className="text-sm font-bold text-client-700">
                  {pending} candidature{pending > 1 ? "s" : ""} en attente de réponse du client
                </p>
                <p className="text-xs text-client-600">Continuez à postuler pour augmenter vos chances.</p>
              </div>
            )}
            {offers.slice(0, 3).map((o) => (
              <Link key={o.id} href="/artisan/offres" className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span>{emojiFor(o.category)}</span>
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{o.title}</p>
                    <p className="text-xs text-gray-400">par {o.clientName}</p>
                  </div>
                </div>
                {o.urgent && <Badge tone="red">Urgent</Badge>}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-gray-900">
          <Star size={15} className="text-artisan-500" /> Avis récents
        </h2>
        {reviews.count === 0 ? (
          <p className="text-sm text-gray-400">Aucun avis pour l&apos;instant.</p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-gray-600">
            <Stars value={reviews.avg} /> {reviews.avg.toFixed(1)}/5 — {reviews.count} avis reçus
          </p>
        )}
        <Link href="/artisan/profil" className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-artisan-500 px-4 py-3 text-sm font-bold text-gray-900 transition active:scale-95">
          <Send size={15} /> Gérer mon profil & portfolio
        </Link>
      </section>

      {notifs.length > 0 && (
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-gray-900">Dernières notifications</h2>
          <div className="space-y-2">
            {notifs.map((n) => (
              <Link key={n.id} href={n.link || "/notifications"} className="block rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">
                {n.content}
              </Link>
            ))}
          </div>
        </section>
      )}

      <button onClick={() => refresh()} className="w-full rounded-2xl border border-gray-200 py-3 text-sm font-bold text-gray-500">
        Actualiser
      </button>
    </div>
  );
}
