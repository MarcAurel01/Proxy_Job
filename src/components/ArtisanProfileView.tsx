"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Avatar, CategoryIcon, Empty, StarRatingInput, Stars } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { PortfolioViewerModal } from "@/components/PortfolioViewerModal";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { api } from "@/lib/api-client";
import { getStoredLocation } from "@/lib/location";
import { formatKm } from "@/lib/distance";
import { useBodyScrollLock, useFocusTrap } from "@/lib/use-focus-trap";
import { safeImageSrc } from "@/lib/validation";
import type { OfferItem, PortfolioItem, ReviewItem } from "@/lib/types";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Eye,
  Flag,
  FolderOpen,
  Heart,
  Images,
  MapPin,
  MessageCircle,
  Pencil,
  SlidersHorizontal,
  Star,
  UserX,
  X,
} from "lucide-react";

type Detail = {
  artisan: {
    id: string;
    proxyjob_id?: string;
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
  portfolio: PortfolioItem[];
  reviews: ReviewItem[];
  rating: number;
  reviewCount: number;
  isFavorite: boolean;
  distanceKm: number | null;
};

export function ArtisanProfileSkeleton() {
  return (
    <div role="status" aria-label="Chargement du profil" className="space-y-4">
      <div className="pj-skeleton h-9 w-24 rounded-full" />
      <div className="grid grid-cols-1 gap-5 pb-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="pj-skeleton h-64 rounded-3xl" />
          <div className="pj-skeleton h-28 rounded-3xl" />
        </div>
        <div className="space-y-4 lg:col-span-7">
          <div className="pj-skeleton h-40 rounded-3xl" />
          <div className="pj-skeleton h-40 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}

export function ArtisanProfileView({ id }: { id: string | null | undefined }) {
  const { me, refresh } = useSession();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [fav, setFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [eligibleOffers, setEligibleOffers] = useState<Array<{ id: string; title: string }>>([]);
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState("");
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarView, setAvatarView] = useState(false);
  const [portfolioModal, setPortfolioModal] = useState<{ mode?: "compare" | "gallery"; itemId?: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const notify = (text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  };

  const viewerId = me?.user?.id ?? null;
  const hasClientSpace = Boolean(me?.spaces?.includes("client"));

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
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
      if (reqIdRef.current !== reqId) return;
      setData(res);
      setFav(res.isFavorite);
      if (viewerId && viewerId !== res.artisan.id && hasClientSpace) {
        api<{ offers: OfferItem[] }>("/api/offers?mine=1&status=completed")
          .then((offRes) => {
            if (reqIdRef.current !== reqId) return;
            const matching = offRes.offers
              .filter((o) => o.status === "completed" && o.acceptedArtisanId === res.artisan.id && !o.reviewed)
              .map((o) => ({ id: o.id, title: o.title }));
            setEligibleOffers(matching);
            setSelectedOfferId(matching[0]?.id ?? "");
          })
          .catch(() => {
            if (reqIdRef.current === reqId) setEligibleOffers([]);
          });
      } else {
        setEligibleOffers([]);
        setSelectedOfferId("");
      }
    } catch (e) {
      if (reqIdRef.current !== reqId) return;
      setLoadError((e as Error).message || "Profil jobeur introuvable.");
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
    }
  }, [id, viewerId, hasClientSpace]);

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
    if (!id || busy) return;
    const targetOfferId = selectedOfferId || eligibleOffers[0]?.id;
    if (!targetOfferId) {
      setModalError("Aucune prestation terminée non évaluée avec ce jobeur.");
      return;
    }
    setModalError("");
    setBusy(true);
    try {
      await api("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ artisanId: id, offerId: targetOfferId, rating, comment }),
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
    if (!id || busy) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 10) {
      setModalError("Décrivez le motif du signalement (10 caractères minimum).");
      return;
    }
    setModalError("");
    setBusy(true);
    try {
      await api("/api/report", { method: "POST", body: JSON.stringify({ reportedId: id, reason: cleanReason }) });
      notify("Merci, votre signalement a été transmis à notre équipe.", "ok");
      setShowReport(false);
      setReason("");
    } catch (e) {
      setModalError((e as Error).message || "Impossible d'envoyer le signalement.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <ArtisanProfileSkeleton />;

  if (loadError || !data) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-6">
        <Empty
          icon={UserX}
          tone="client"
          title="Profil introuvable"
          text={loadError || "Ce jobeur n'est plus disponible."}
        />
        <div className="flex flex-wrap justify-center gap-2.5">
          {id && (
            <button
              type="button"
              onClick={() => void load()}
              className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
            >
              Réessayer
            </button>
          )}
          <Link
            href="/client/recherche"
            className="pj-btn min-h-11 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-client-700"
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackButton fallbackHref={isSelf ? "/artisan/profil" : "/client/recherche"} label="Retour" />
        {isSelf && (
          <Link
            href="/artisan/profil"
            className="pj-interactive inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Pencil size={14} aria-hidden="true" className="text-amber-700" />
            Modifier mon profil pro
          </Link>
        )}
      </div>

      {isSelf && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-client-200 bg-client-50/85 px-4 py-3 text-xs font-semibold text-client-900">
          <span className="inline-flex items-center gap-2">
            <Eye size={15} aria-hidden="true" className="shrink-0 text-client-600" />
            Aperçu public : voici comment les clients voient votre profil Jobeur.
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-client-700 ring-1 ring-client-200/80 tabular-nums">
            <Eye size={13} aria-hidden="true" />
            {a.views} vue{a.views > 1 ? "s" : ""} unique{a.views > 1 ? "s" : ""}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 pb-4 lg:grid-cols-12">
        {/* Colonne gauche : Carte identité + KPIs + Actions */}
        <div className="space-y-4 lg:col-span-5">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-5 text-white shadow-[var(--shadow-float)] sm:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-14 h-44 w-44 rounded-full bg-artisan-400/15 blur-2xl"
            />
            <div className="relative flex items-center gap-4">
              {safeImageSrc(a.avatar) ? (
                <button
                  type="button"
                  aria-label={`Agrandir la photo de ${a.name}`}
                  onClick={() => setAvatarView(true)}
                  className="shrink-0 rounded-full ring-4 ring-white/20 transition-transform hover:scale-[1.03] active:scale-95"
                >
                  <Avatar name={a.name} src={a.avatar} size="xl" />
                </button>
              ) : (
                <div className="shrink-0 rounded-full ring-4 ring-white/20">
                  <Avatar name={a.name} size="xl" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="max-w-full truncate font-display text-xl font-bold">{a.name}</h1>
                  {a.emailVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-artisan-500/20 px-2 py-0.5 text-[10px] font-semibold text-artisan-200 ring-1 ring-artisan-300/30">
                      <CheckCircle2 size={11} aria-hidden="true" /> Vérifié
                    </span>
                  )}
                </div>
                <div className="mt-1">
                  <PresenceBadge userId={a.id} showLastSeen inverted />
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-client-100">
                  <span className="inline-flex items-center gap-1 font-semibold text-white">
                    <CategoryIcon category={a.activity} size={14} /> {a.activity}
                  </span>
                  {a.entityType === "entreprise" && a.companyName && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-client-100">
                      <Building2 size={11} aria-hidden="true" /> {a.companyName}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {/* Indicateurs clés (KPI strip) */}
            <div className="relative mt-4 grid grid-cols-3 divide-x divide-white/15 rounded-2xl border border-white/15 bg-white/10 py-2.5 text-center backdrop-blur-xs">
              <div className="px-2">
                <p className="flex items-center justify-center gap-1 font-display text-base font-bold text-white tabular-nums">
                  <Star size={14} aria-hidden="true" className="fill-artisan-400 text-artisan-400" />
                  {data.reviewCount > 0 ? data.rating.toFixed(1) : "—"}
                </p>
                <p className="text-[10px] font-medium text-client-100 tabular-nums">
                  {data.reviewCount} avis
                </p>
              </div>
              <div className="px-2">
                <p className="font-display text-base font-bold text-white tabular-nums">
                  {a.completedJobs}
                </p>
                <p className="text-[10px] font-medium text-client-100">
                  Prestation{a.completedJobs > 1 ? "s" : ""}
                </p>
              </div>
              <div className="px-2">
                <p className="truncate font-display text-sm font-bold text-white tabular-nums">
                  {data.distanceKm !== null ? formatKm(data.distanceKm) : a.city || "Local"}
                </p>
                <p className="truncate text-[10px] font-medium text-client-100">
                  {data.distanceKm !== null ? (a.city || "À proximité") : "Zone"}
                </p>
              </div>
            </div>

            {a.proxyjob_id && (
              <ProxyJobIdBadge
                proxyjobId={a.proxyjob_id}
                variant="inverted"
                className="relative mt-4 w-full"
              />
            )}

            {!isSelf && (
              <div className="relative mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Link
                  href={`/messagerie?with=${encodeURIComponent(a.id)}`}
                  className="pj-btn min-h-11 rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-client-700 hover:bg-client-50"
                >
                  <MessageCircle size={16} aria-hidden="true" /> Envoyer un message
                </Link>
                <button
                  type="button"
                  onClick={toggleFav}
                  disabled={favBusy}
                  aria-pressed={fav}
                  className="pj-btn min-h-11 rounded-2xl bg-white/15 px-4 py-3 text-sm font-semibold text-white backdrop-blur hover:bg-white/25"
                >
                  <Heart size={16} aria-hidden="true" className={fav ? "fill-red-400 text-red-400" : ""} />
                  {fav ? "Dans vos favoris" : "Favoris"}
                </button>
              </div>
            )}
          </div>

          {!isSelf && (
            <>
              {eligibleOffers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError("");
                    setShowReview(true);
                  }}
                  className="pj-btn min-h-12 w-full rounded-2xl bg-artisan-500 px-6 py-3.5 text-base font-semibold text-slate-950 hover:brightness-95"
                >
                  <Star size={20} aria-hidden="true" className="fill-slate-950 text-slate-950" /> Noter ce jobeur
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setModalError("");
                  setShowReport(true);
                }}
                className="pj-interactive flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50/70 hover:text-red-700"
              >
                <Flag size={14} aria-hidden="true" /> Signaler ce profil
              </button>
            </>
          )}
        </div>

        {/* Colonne droite : Bio, Disponibilité, Portfolio, Avis */}
        <div className="space-y-4 lg:col-span-7">
          <section className="soft-card p-5">
            <h2 className="mb-2 text-sm font-bold text-slate-900">À propos</h2>
            <p className="text-sm leading-relaxed text-slate-600">
              {a.description || "Ce jobeur n'a pas encore ajouté de présentation détaillée."}
            </p>
            {(a.skills ?? []).length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {a.skills.map((s) => (
                  <span key={s} className="rounded-full bg-client-50 px-3 py-1 text-xs font-semibold text-client-700">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="soft-card p-5">
            <h2 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CalendarClock size={16} aria-hidden="true" className="text-client-600" /> Disponibilité &amp; zone
            </h2>
            <p className="mb-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <MapPin size={14} aria-hidden="true" className="text-client-600" /> {locationText}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(a.availability?.days ?? []).length === 0 ? (
                <span className="text-sm text-slate-500">À définir</span>
              ) : (
                (a.availability?.days ?? []).map((d) => (
                  <span key={d} className="rounded-xl bg-artisan-100 px-3 py-1 text-xs font-semibold text-amber-900">
                    {d}
                  </span>
                ))
              )}
            </div>
            {a.availability?.hours && <p className="mt-2.5 text-sm font-medium text-slate-600">{a.availability.hours}</p>}
            {a.completedJobs > 0 && (
              <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={14} aria-hidden="true" /> {a.completedJobs} prestations réalisées
              </p>
            )}
          </section>

          {data.portfolio.length > 0 && (
            <section className="soft-card p-5">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">Portfolio &amp; Réalisations</h2>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Comparatif Avant / Après &amp; Dossiers galerie
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPortfolioModal({})}
                  className="pj-btn min-h-11 rounded-2xl bg-client-600 px-4 py-2 text-xs font-semibold text-white hover:bg-client-700"
                >
                  <Images size={15} aria-hidden="true" />
                  Voir Portfolio
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.portfolio.map((p) => {
                  const isGallery = p.kind === "gallery";
                  const galleryCount = p.galleryUrls?.length ?? 0;
                  const thumb = safeImageSrc(
                    isGallery ? (p.galleryUrls?.[0] || p.afterUrl || p.beforeUrl) : (p.afterUrl || p.beforeUrl)
                  );
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setPortfolioModal({
                          mode: isGallery ? "gallery" : "compare",
                          itemId: p.id,
                        })
                      }
                      className="soft-card-hover group overflow-hidden rounded-2xl border border-slate-200/75 bg-slate-50/50 text-left"
                    >
                      {thumb && (
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                          <img src={thumb} alt={p.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                            {isGallery ? (
                              <>
                                <FolderOpen size={11} aria-hidden="true" />
                                {galleryCount} photo{galleryCount > 1 ? "s" : ""}
                              </>
                            ) : (
                              <>
                                <SlidersHorizontal size={11} aria-hidden="true" />
                                Avant / Après
                              </>
                            )}
                          </span>
                        </div>
                      )}
                      <div className="p-3">
                        <p className="break-words text-xs font-semibold text-slate-800">{p.title}</p>
                        {p.description && <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-slate-500">{p.description}</p>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="soft-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Avis ({data.reviewCount})</h2>
              {!isSelf && eligibleOffers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError("");
                    setShowReview(true);
                  }}
                  className="pj-interactive inline-flex min-h-11 items-center rounded-xl bg-client-50 px-3 text-xs font-semibold text-client-700 hover:bg-client-100/80"
                >
                  Laisser un avis
                </button>
              )}
            </div>
            {data.reviews.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun avis pour le moment.</p>
            ) : (
              <div className="space-y-3">
                {data.reviews.map((r) => (
                  <div key={r.id} className="rounded-2xl bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="break-words text-xs font-semibold text-slate-800">{r.clientName}</p>
                      <Stars value={r.rating} size={12} />
                    </div>
                    {r.comment && <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-600">{r.comment}</p>}
                    <p className="mt-1.5 text-[10px] text-slate-500">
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
        <div role={toast.tone === "err" ? "alert" : "status"} className="animate-pj-slide fixed inset-x-0 bottom-24 z-40 mx-auto max-w-md px-6 lg:bottom-8">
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
          <p className="text-xs text-slate-600">
            Prestation validée avec {a.name} :
          </p>
          {eligibleOffers.length > 1 && (
            <select
              aria-label="Prestation concernée"
              value={selectedOfferId}
              onChange={(e) => setSelectedOfferId(e.target.value)}
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-client-500"
            >
              {eligibleOffers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          )}
          <div className="flex justify-center py-2">
            <StarRatingInput value={rating} onChange={setRating} size={28} />
          </div>
          <textarea
            aria-label="Votre avis sur la prestation"
            maxLength={1000}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-base outline-none focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100 sm:text-sm"
            rows={3}
            placeholder="Votre avis sur la prestation…"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {modalError && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{modalError}</p>}
          <button
            type="button"
            onClick={submitReview}
            disabled={busy}
            className="pj-btn mt-3 min-h-11 w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700 disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Publier mon avis"}
          </button>
        </Modal>
      )}

      {showReport && (
        <Modal onClose={() => setShowReport(false)} title="Signaler un utilisateur">
          <p className="text-sm text-slate-600">
            Décrivez le motif du signalement. Notre équipe examinera votre demande.
          </p>
          {a.proxyjob_id && (
            <ProxyJobIdBadge
              proxyjobId={a.proxyjob_id}
              variant="compact"
              className="mt-3 w-full justify-between"
            />
          )}
          <textarea
            aria-label="Motif du signalement"
            aria-invalid={Boolean(modalError)}
            minLength={10}
            maxLength={1000}
            className="mt-3 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-base outline-none focus:border-red-500 focus:bg-white focus:ring-2 focus:ring-red-100 sm:text-sm"
            rows={3}
            placeholder="Motif du signalement (10 caractères minimum)…"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (modalError) setModalError("");
            }}
          />
          {modalError && <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{modalError}</p>}
          <button
            type="button"
            onClick={submitReport}
            disabled={busy || reason.trim().length < 10}
            className="pj-btn mt-3 min-h-11 w-full rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {busy ? "Envoi…" : "Envoyer le signalement"}
          </button>
        </Modal>
      )}

      {avatarView && safeImageSrc(a.avatar) && (
        <Lightbox images={[{ src: safeImageSrc(a.avatar), alt: a.name }]} onClose={() => setAvatarView(false)} />
      )}

      {portfolioModal !== null && data.portfolio.length > 0 && (
        <PortfolioViewerModal
          items={data.portfolio}
          initialMode={portfolioModal.mode}
          initialItemId={portfolioModal.itemId}
          onClose={() => setPortfolioModal(null)}
        />
      )}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true, onClose);
  useBodyScrollLock(true);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
      className="animate-pj-fade fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-xs sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pj-slide max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-2 flex items-center justify-between">
          <h3 id={titleId} className="font-bold text-slate-900">
            {title}
          </h3>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
