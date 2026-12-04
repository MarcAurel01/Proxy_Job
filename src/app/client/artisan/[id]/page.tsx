"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { Avatar, Stars, Badge, Spinner } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import { getStoredLocation } from "@/lib/location";
import { formatKm } from "@/lib/distance";
import { emojiFor, DAYS } from "@/lib/constants";
import type { ReviewItem } from "@/lib/types";
import {
  Heart,
  MessageCircle,
  Star,
  MapPin,
  Building2,
  Flag,
  CheckCircle2,
  X,
  CalendarClock,
  Eye,
} from "lucide-react";

type Detail = {
  artisan: {
    id: string;
    name: string;
    avatar: string | null;
    activity: string;
    entityType: "particulier" | "entreprise";
    companyName: string | null;
    description: string | null;
    skills: string[];
    availability: { days: string[]; hours: string };
    views: number;
    completedJobs: number;
    emailVerified: boolean;
  };
  portfolio: { id: string; title: string; beforeUrl: string; afterUrl: string; description: string | null }[];
  reviews: ReviewItem[];
  rating: number;
  reviewCount: number;
  isFavorite: boolean;
  distanceKm: number;
};

export default function ArtisanDetailPage() {
  return (
    <AppShell space="client">
      <DetailView />
    </AppShell>
  );
}

function DetailView() {
  const { id } = useParams<{ id: string }>();
  const { me } = useSession();
  const [data, setData] = useState<Detail | null>(null);
  const [fav, setFav] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarView, setAvatarView] = useState(false);
  const [portfolioView, setPortfolioView] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { lat, lng } = getStoredLocation();
    const res = await api<Detail>(`/api/artisans/${id}?lat=${lat}&lng=${lng}`);
    setData(res);
    setFav(res.isFavorite);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleFav() {
    try {
      const r = await api<{ favorite: boolean }>("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ artisanId: id }),
      });
      setFav(r.favorite);
    } catch {
      // ignore
    }
  }

  async function submitReview() {
    setBusy(true);
    try {
      await api("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ artisanId: id, rating, comment }),
      });
      setMsg("Merci ! Votre avis a été publié.");
      setTimeout(() => setMsg(""), 4000);
      setShowReview(false);
      load();
    } catch (e) {
      setMsg((e as Error).message);
      setTimeout(() => setMsg(""), 4000);
    } finally {
      setBusy(false);
    }
  }

  async function submitReport() {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      await api("/api/report", { method: "POST", body: JSON.stringify({ reportedId: id, reason }) });
      setMsg("Merci, votre signalement a été transmis à notre équipe.");
      setTimeout(() => setMsg(""), 4000);
      setShowReport(false);
    } catch (e) {
      setMsg((e as Error).message);
      setTimeout(() => setMsg(""), 4000);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Spinner />;
  const a = data.artisan;

  return (
    <div className="space-y-4 pb-4">
      <div className="rounded-2xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white">
        <div className="flex items-center gap-4">
          {a.avatar ? (
            <button onClick={() => setAvatarView(true)} className="shrink-0 transition active:scale-95">
              <Avatar name={a.name} src={a.avatar} size="xl" />
            </button>
          ) : (
            <Avatar name={a.name} size="xl" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-xl font-extrabold">{a.name}</h1>
              {a.emailVerified && <CheckCircle2 size={18} className="shrink-0 text-artisan-300" />}
            </div>
            <p className="flex items-center gap-1 text-sm text-client-100">
              <span>{emojiFor(a.activity)}</span> {a.activity}
              {a.entityType === "entreprise" && a.companyName && (
                <span className="flex items-center gap-0.5 text-xs">
                  <Building2 size={12} /> {a.companyName}
                </span>
              )}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="flex items-center gap-1">
                <MapPin size={13} /> {formatKm(data.distanceKm)}
              </span>
              <span className="flex items-center gap-1">
                <Stars value={data.rating} size={13} /> {data.rating.toFixed(1)} ({data.reviewCount})
              </span>
              <span className="flex items-center gap-1">
                <Eye size={13} /> {a.views} vues
              </span>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link
            href={`/messagerie?with=${id}`}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/15 px-4 py-3 text-sm font-bold backdrop-blur transition active:scale-95"
          >
            <MessageCircle size={16} /> Contacter
          </Link>
          <button
            onClick={toggleFav}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/15 px-4 py-3 text-sm font-bold backdrop-blur transition active:scale-95"
          >
            <Heart size={16} className={fav ? "fill-red-500 text-red-500" : ""} />
            {fav ? "Favori" : "Favoris"}
          </button>
        </div>
      </div>

      <button
        onClick={() => setShowReview(true)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 text-base font-bold text-white shadow-lg transition active:scale-95"
      >
        <Star size={22} className="fill-white text-white" /> Noter cet artisan
      </button>

      {a.description && (
        <section className="rounded-2xl border border-gray-100 bg-white p-4">
          <h2 className="mb-1.5 text-sm font-bold text-gray-900">À propos</h2>
          <p className="text-sm leading-relaxed text-gray-600">{a.description}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(a.skills ?? []).map((s) => (
              <span key={s} className="rounded-full bg-client-50 px-3 py-1 text-xs font-semibold text-client-700">
                {s}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-gray-100 bg-white p-4">
        <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-gray-900">
          <CalendarClock size={15} className="text-client-600" /> Disponibilité
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {(a.availability?.days ?? []).length === 0 ? (
            <span className="text-sm text-gray-400">À définir</span>
          ) : (
            (a.availability?.days ?? []).map((d) => (
              <span key={d} className="rounded-lg bg-artisan-100 px-2.5 py-1 text-xs font-bold text-artisan-600">
                {d}
              </span>
            ))
          )}
        </div>
        <p className="mt-2 text-sm text-gray-600">{a.availability?.hours ?? ""}</p>
        {a.completedJobs > 0 && (
          <p className="mt-2 text-xs font-semibold text-green-700">✓ {a.completedJobs} prestations réalisées</p>
        )}
      </section>

      {data.portfolio.length > 0 && (
        <section className="rounded-2xl border border-gray-100 bg-white p-4">
          <h2 className="mb-3 text-sm font-bold text-gray-900">Portfolio — avant / après</h2>
          <div className="grid grid-cols-2 gap-3">
            {data.portfolio.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setPortfolioView(i)}
                className="overflow-hidden rounded-xl border border-gray-100 text-left transition active:scale-95"
              >
                {p.afterUrl && <img src={p.afterUrl} alt={p.title} loading="lazy" className="h-28 w-full object-cover" />}
                <div className="p-2.5">
                  <p className="text-xs font-bold text-gray-800">{p.title}</p>
                  {p.description && <p className="mt-0.5 line-clamp-2 text-[11px] text-gray-500">{p.description}</p>}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-gray-100 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">Avis ({data.reviewCount})</h2>
          <button
            onClick={() => setShowReview(true)}
            className="text-xs font-bold text-client-600 underline"
          >
            Laisser un avis
          </button>
        </div>
        {data.reviews.length === 0 ? (
          <p className="text-sm text-gray-400">Aucun avis pour le moment.</p>
        ) : (
          <div className="space-y-3">
            {data.reviews.map((r) => (
              <div key={r.id} className="rounded-xl bg-gray-50 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-gray-800">{r.clientName}</p>
                  <Stars value={r.rating} size={12} />
                </div>
                {r.comment && <p className="mt-1 text-xs leading-relaxed text-gray-600">{r.comment}</p>}
                <p className="mt-1 text-[10px] text-gray-400">
                  {new Date(r.createdAt).toLocaleDateString("fr-FR")}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <button
        onClick={() => setShowReport(true)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600 transition active:scale-95"
      >
        <Flag size={15} /> Signaler cet utilisateur
      </button>

      {msg && (
        <div role="status" className="fixed inset-x-0 bottom-24 z-50 mx-auto max-w-md px-6">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-lg">
            <span>{msg}</span>
            <button type="button" aria-label="Fermer la notification" onClick={() => setMsg("")} className="rounded-full p-1 text-gray-300 hover:text-white">
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {showReview && (
        <Modal onClose={() => setShowReview(false)} title="Noter cet artisan">
          <div className="flex justify-center gap-1 py-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Note ${n} sur 5`}
                aria-pressed={n <= rating}
                onClick={() => setRating(n)}
                className="flex h-11 w-11 items-center justify-center rounded-xl"
              >
                <Star size={28} className={n <= rating ? "fill-artisan-500 text-artisan-500" : "text-gray-300"} />
              </button>
            ))}
          </div>
          <textarea
            className="mt-3 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-client-500"
            rows={3}
            placeholder="Votre avis sur la prestation…"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <button
            onClick={submitReview}
            disabled={busy}
            className="mt-3 w-full rounded-xl bg-client-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Publier mon avis"}
          </button>
        </Modal>
      )}

      {showReport && (
        <Modal onClose={() => setShowReport(false)} title="Signaler un utilisateur">
          <p className="text-sm text-gray-500">
            Décrivez le motif du signalement. Notre équipe examinera votre demande.
          </p>
          <textarea
            className="mt-3 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-red-500"
            rows={3}
            placeholder="Motif du signalement…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            onClick={submitReport}
            disabled={busy || !reason.trim()}
            className="mt-3 w-full rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Envoyer le signalement"}
          </button>
        </Modal>
      )}

      {/* Visionneuse : photo de profil */}
      {avatarView && a.avatar && (
        <Lightbox images={[{ src: a.avatar, alt: a.name }]} onClose={() => setAvatarView(false)} />
      )}

      {/* Visionneuse : portfolio en galerie verticale */}
      {portfolioView !== null && data.portfolio.length > 0 && (
        <Lightbox
          gallery
          initialIndex={portfolioView}
          onClose={() => setPortfolioView(null)}
          images={data.portfolio.map((p) => ({
            src: p.afterUrl || p.beforeUrl || "",
            alt: p.title,
          }))}
        />
      )}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-bold text-gray-900">{title}</h3>
          <button type="button" aria-label="Fermer" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
