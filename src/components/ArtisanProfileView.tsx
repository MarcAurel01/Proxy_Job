"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { Avatar, CategoryIcon, Empty, Spinner, Stars } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { PresenceBadge } from "@/components/PresenceBadge";
import { api } from "@/lib/api-client";
import { getStoredLocation } from "@/lib/location";
import { formatKm } from "@/lib/distance";
import type { ReviewItem } from "@/lib/types";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  Star,
  UserX,
  X,
} from "lucide-react";

type Detail = {
  artisan: {
    id: string;
    name: string;
    avatar: string | null;
    city: string;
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
  distanceKm: number | null;
};

export function ArtisanProfileView({ id }: { id: string | null | undefined }) {
  const { me, refresh } = useSession();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [fav, setFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState("");
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarView, setAvatarView] = useState(false);
  const [portfolioView, setPortfolioView] = useState<number | null>(null);

  const notify = (text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4000);
  };

  const load = useCallback(async () => {
    if (!id) {
      setLoadError("Identifiant de jobeur manquant.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const pos = getStoredLocation();
      const qs = pos ? `?lat=${pos.lat}&lng=${pos.lng}` : "";
      const res = await api<Detail>(`/api/artisans/${encodeURIComponent(id)}${qs}`);
      setData(res);
      setFav(res.isFavorite);
    } catch (e) {
      setLoadError((e as Error).message || "Profil jobeur introuvable.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleFav() {
    if (!id || favBusy) return;
    setFavBusy(true);
    try {
      const r = await api<{ favorite: boolean }>("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ artisanId: id }),
      });
      setFav(r.favorite);
      notify(r.favorite ? "Ajouté aux favoris." : "Retiré des favoris.", "ok");
      void refresh();
    } catch (e) {
      notify((e as Error).message || "Impossible de modifier les favoris.", "err");
    } finally {
      setFavBusy(false);
    }
  }

  async function submitReview() {
    if (!id) return;
    setModalError("");
    setBusy(true);
    try {
      await api("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ artisanId: id, rating, comment }),
      });
      notify("Merci ! Votre avis a été publié.", "ok");
      setShowReview(false);
      setComment("");
      load();
    } catch (e) {
      setModalError((e as Error).message || "Impossible de publier votre avis.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReport() {
    if (!id || !reason.trim()) return;
    setModalError("");
    setBusy(true);
    try {
      await api("/api/report", { method: "POST", body: JSON.stringify({ reportedId: id, reason }) });
      notify("Merci, votre signalement a été transmis à notre équipe.", "ok");
      setShowReport(false);
      setReason("");
    } catch (e) {
      setModalError((e as Error).message || "Impossible d'envoyer le signalement.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner />;

  if (loadError || !data) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-6">
        <Empty
          icon={UserX}
          tone="client"
          title="Profil introuvable"
          text={loadError || "Ce jobeur n'est plus disponible."}
        />
        <div className="flex justify-center">
          <Link
            href="/client/recherche"
            className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-transform active:scale-95"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Retour à la recherche
          </Link>
        </div>
      </div>
    );
  }

  const a = data.artisan;
  const isSelf = me?.user?.id === a.id;
  const locationText = a.city
    ? data.distanceKm !== null
      ? `${a.city} · ${formatKm(data.distanceKm)}`
      : a.city
    : data.distanceKm !== null
      ? formatKm(data.distanceKm)
      : "Ville non renseignée";

  const galleryImages = data.portfolio.flatMap((p) => {
    const imgs: { src: string; alt: string }[] = [];
    if (p.beforeUrl) imgs.push({ src: p.beforeUrl, alt: `Avant — ${p.title}` });
    if (p.afterUrl) imgs.push({ src: p.afterUrl, alt: `Après — ${p.title}` });
    return imgs;
  });

  return (
    <div className="space-y-4">
      <div>
        <Link
          href="/client/recherche"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-slate-100 sm:text-sm"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Retour à la recherche
        </Link>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 pb-4 lg:grid-cols-12">
        {/* Colonne gauche : Carte identité + Actions */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white shadow-lg sm:p-6">
            <div className="flex items-center gap-4">
              {a.avatar ? (
                <button
                  type="button"
                  aria-label={`Agrandir la photo de ${a.name}`}
                  onClick={() => setAvatarView(true)}
                  className="shrink-0 transition-transform active:scale-95"
                >
                  <Avatar name={a.name} src={a.avatar} size="xl" />
                </button>
              ) : (
                <Avatar name={a.name} size="xl" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-extrabold">{a.name}</h1>
                  {a.emailVerified && (
                    <CheckCircle2 size={18} aria-hidden="true" className="shrink-0 text-artisan-400" />
                  )}
                </div>
                <div className="mt-1">
                  <PresenceBadge userId={a.id} showLastSeen inverted />
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-client-100">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <CategoryIcon category={a.activity} size={14} /> {a.activity}
                  </span>
                  {a.entityType === "entreprise" && a.companyName && (
                    <span className="inline-flex items-center gap-1 text-xs text-client-200">
                      <Building2 size={12} aria-hidden="true" /> {a.companyName}
                    </span>
                  )}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-client-100">
                  <span className="inline-flex items-center gap-1 font-semibold text-white">
                    <MapPin size={13} aria-hidden="true" /> {locationText}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Stars value={data.rating} size={13} /> {data.rating.toFixed(1)} ({data.reviewCount})
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-200">
                    <CheckCircle2 size={13} aria-hidden="true" /> {a.completedJobs} prestation{a.completedJobs > 1 ? "s" : ""} réalisée{a.completedJobs > 1 ? "s" : ""}
                  </span>
                </div>
              </div>
            </div>

            {!isSelf ? (
              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Link
                  href={`/messagerie?with=${encodeURIComponent(a.id)}`}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-extrabold text-client-600 shadow-xs transition-transform active:scale-95"
                >
                  <MessageCircle size={16} aria-hidden="true" /> Envoyer un message
                </Link>
                <button
                  type="button"
                  onClick={toggleFav}
                  disabled={favBusy}
                  aria-pressed={fav}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 py-3 text-sm font-bold backdrop-blur transition-transform active:scale-95 disabled:opacity-60"
                >
                  <Heart size={16} aria-hidden="true" className={fav ? "fill-red-400 text-red-400" : ""} />
                  {fav ? "Favori" : "Favoris"}
                </button>
              </div>
            ) : (
              <p className="mt-4 rounded-2xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white">
                Aperçu public de votre profil tel qu&apos;il apparaît aux clients.
              </p>
            )}
          </div>

          {!isSelf && (
            <>
              <button
                type="button"
                onClick={() => {
                  setModalError("");
                  setShowReview(true);
                }}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-6 py-3.5 text-base font-extrabold text-slate-950 shadow-md transition-transform active:scale-[0.98]"
              >
                <Star size={20} aria-hidden="true" className="fill-slate-950 text-slate-950" /> Noter ce jobeur
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalError("");
                  setShowReport(true);
                }}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50/80 px-4 py-3 text-sm font-bold text-red-600 transition-transform active:scale-[0.98]"
              >
                <Flag size={15} aria-hidden="true" /> Signaler cet utilisateur
              </button>
            </>
          )}
        </div>

        {/* Colonne droite : Bio, Disponibilité, Portfolio, Avis */}
        <div className="space-y-4 lg:col-span-7">
          <section className="soft-card p-5">
            <h2 className="mb-2 text-sm font-extrabold text-slate-900">À propos</h2>
            <p className="text-sm leading-relaxed text-slate-600">
              {a.description || "Ce jobeur n'a pas encore ajouté de présentation détaillée."}
            </p>
            {(a.skills ?? []).length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {a.skills.map((s) => (
                  <span key={s} className="rounded-full bg-client-50 px-3 py-1 text-xs font-bold text-client-700">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="soft-card p-5">
            <h2 className="mb-2.5 flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <CalendarClock size={16} aria-hidden="true" className="text-client-600" /> Disponibilité &amp; zone
            </h2>
            <p className="mb-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <MapPin size={14} aria-hidden="true" className="text-client-600" /> {locationText}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(a.availability?.days ?? []).length === 0 ? (
                <span className="text-sm text-slate-400">À définir</span>
              ) : (
                (a.availability?.days ?? []).map((d) => (
                  <span key={d} className="rounded-xl bg-artisan-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                    {d}
                  </span>
                ))
              )}
            </div>
            {a.availability?.hours && <p className="mt-2.5 text-sm font-medium text-slate-600">{a.availability.hours}</p>}
            {a.completedJobs > 0 && (
              <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 size={14} aria-hidden="true" /> {a.completedJobs} prestations réalisées
              </p>
            )}
          </section>

          {data.portfolio.length > 0 && (
            <section className="soft-card p-5">
              <h2 className="mb-3 text-sm font-extrabold text-slate-900">Portfolio — avant / après</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.portfolio.map((p) => {
                  const thumb = p.afterUrl || p.beforeUrl;
                  const galleryIdx = galleryImages.findIndex((g) => g.src === thumb);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPortfolioView(Math.max(0, galleryIdx))}
                      className="overflow-hidden rounded-2xl border border-slate-200/75 bg-slate-50/50 text-left transition-transform active:scale-[0.98]"
                    >
                      {thumb && (
                        <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                          <img src={thumb} alt={p.title} loading="lazy" className="h-full w-full object-cover" />
                        </div>
                      )}
                      <div className="p-3">
                        <p className="text-xs font-extrabold text-slate-800">{p.title}</p>
                        {p.description && <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{p.description}</p>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="soft-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">Avis ({data.reviewCount})</h2>
              {!isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError("");
                    setShowReview(true);
                  }}
                  className="inline-flex min-h-11 items-center px-2 text-xs font-bold text-client-600 underline"
                >
                  Laisser un avis
                </button>
              )}
            </div>
            {data.reviews.length === 0 ? (
              <p className="text-sm text-slate-400">Aucun avis pour le moment.</p>
            ) : (
              <div className="space-y-3">
                {data.reviews.map((r) => (
                  <div key={r.id} className="rounded-2xl bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-slate-800">{r.clientName}</p>
                      <Stars value={r.rating} size={12} />
                    </div>
                    {r.comment && <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{r.comment}</p>}
                    <p className="mt-1.5 text-[10px] text-slate-400">
                      {new Date(r.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {toast && (
        <div role={toast.tone === "err" ? "alert" : "status"} className="animate-pj-slide fixed inset-x-0 bottom-24 z-40 mx-auto max-w-md px-6 md:bottom-8">
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl ${
              toast.tone === "err" ? "bg-red-600" : "bg-slate-900"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              aria-label="Fermer la notification"
              onClick={() => setToast(null)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:text-white"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showReview && (
        <Modal onClose={() => setShowReview(false)} title="Noter ce jobeur">
          <p className="text-xs text-slate-500">
            Réservé aux clients ayant validé la fin d&apos;une prestation avec {a.name}.
          </p>
          <div className="flex justify-center gap-1 py-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Note ${n} sur 5`}
                aria-pressed={n <= rating}
                onClick={() => setRating(n)}
                className="flex h-11 w-11 items-center justify-center rounded-2xl"
              >
                <Star size={28} aria-hidden="true" className={n <= rating ? "fill-artisan-500 text-artisan-500" : "text-slate-300"} />
              </button>
            ))}
          </div>
          <textarea
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm outline-none focus:border-client-500 focus:bg-white"
            rows={3}
            placeholder="Votre avis sur la prestation…"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {modalError && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{modalError}</p>}
          <button
            type="button"
            onClick={submitReview}
            disabled={busy}
            className="mt-3 min-h-11 w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Publier mon avis"}
          </button>
        </Modal>
      )}

      {showReport && (
        <Modal onClose={() => setShowReport(false)} title="Signaler un utilisateur">
          <p className="text-sm text-slate-500">
            Décrivez le motif du signalement. Notre équipe examinera votre demande.
          </p>
          <textarea
            className="mt-3 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm outline-none focus:border-red-500 focus:bg-white"
            rows={3}
            placeholder="Motif du signalement…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {modalError && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{modalError}</p>}
          <button
            type="button"
            onClick={submitReport}
            disabled={busy || !reason.trim()}
            className="mt-3 min-h-11 w-full rounded-2xl bg-red-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Envoyer le signalement"}
          </button>
        </Modal>
      )}

      {avatarView && a.avatar && (
        <Lightbox images={[{ src: a.avatar, alt: a.name }]} onClose={() => setAvatarView(false)} />
      )}

      {portfolioView !== null && galleryImages.length > 0 && (
        <Lightbox
          gallery
          initialIndex={portfolioView}
          onClose={() => setPortfolioView(null)}
          images={galleryImages}
        />
      )}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="animate-pj-fade fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-xs sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pj-slide w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-2 flex items-center justify-between">
          <h3 id={titleId} className="font-extrabold text-slate-900">
            {title}
          </h3>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
