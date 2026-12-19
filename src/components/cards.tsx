"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { api } from "@/lib/api-client";
import { currencySymbol, formatMoney } from "@/lib/currency";
import { useCurrency } from "@/lib/use-currency";
import { formatKm } from "@/lib/distance";
import { safeImageSrc } from "@/lib/validation";
import { Avatar, Badge, CategoryIcon, CategoryTile, Stars } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { getLifecycleBadgeMeta, OfferLifecycleStepper } from "@/components/OfferLifecycleStepper";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import type { ArtisanListItem, OfferItem } from "@/lib/types";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  Heart,
  MapPin,
  MessageCircle,
  Send,
  XCircle,
  Zap,
} from "lucide-react";

export function ArtisanCard({
  artisan,
  compact = false,
  onFavoriteChange,
}: {
  artisan: ArtisanListItem;
  compact?: boolean;
  onFavoriteChange?: (artisanId: string, favorite: boolean) => void;
}) {
  const { refresh } = useSession();
  const [fav, setFav] = useState(artisan.isFavorite);
  const [favBusy, setFavBusy] = useState(false);
  const [favError, setFavError] = useState("");

  useEffect(() => {
    setFav(artisan.isFavorite);
  }, [artisan.isFavorite]);

  async function toggleFav(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (favBusy) return;
    setFavError("");
    setFavBusy(true);
    try {
      const r = await api<{ favorite: boolean }>("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ artisanId: artisan.id }),
      });
      setFav(r.favorite);
      onFavoriteChange?.(artisan.id, r.favorite);
      void refresh();
    } catch (ex) {
      setFavError((ex as Error).message || "Impossible de mettre à jour les favoris.");
    } finally {
      setFavBusy(false);
    }
  }

  const locationLabel = artisan.city
    ? artisan.distanceKm !== null
      ? `${artisan.city} · ${formatKm(artisan.distanceKm)}`
      : artisan.city
    : artisan.distanceKm !== null
      ? formatKm(artisan.distanceKm)
      : "Zone non renseignée";

  return (
    <div className="soft-card-hover relative p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <Avatar name={artisan.name} src={artisan.avatar} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/client/artisan?id=${encodeURIComponent(artisan.id)}`}
                  className="max-w-full truncate rounded-xl font-display text-base font-bold text-slate-900 after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-client-500 focus-visible:ring-offset-2"
                >
                  {artisan.name}
                </Link>
                <PresenceBadge userId={artisan.id} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1 rounded-lg bg-client-50 px-2 py-0.5 text-xs font-semibold text-client-600">
                  <CategoryIcon category={artisan.activity} size={13} />
                  {artisan.activity}
                </span>
                {artisan.entityType === "entreprise" && artisan.companyName && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    <Building2 size={12} aria-hidden="true" /> {artisan.companyName}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleFav}
              disabled={favBusy}
              aria-pressed={fav}
              aria-label={fav ? `Retirer ${artisan.name} des favoris` : `Ajouter ${artisan.name} aux favoris`}
              className={`pj-interactive relative z-10 -mr-1.5 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl disabled:opacity-60 ${
                fav ? "bg-red-50 text-red-500 hover:bg-red-100/80" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              }`}
            >
              <Heart size={20} aria-hidden="true" className={fav ? "fill-red-500 text-red-500" : ""} />
            </button>
          </div>

          {favError && (
            <p role="alert" className="relative z-10 mt-1 text-xs font-semibold text-red-600">
              {favError}
            </p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
              <MapPin size={13} aria-hidden="true" className="text-client-600" />
              {locationLabel}
            </span>
            <span className="inline-flex items-center gap-1">
              <Stars value={artisan.rating} size={13} />
              <b className="text-slate-800">{artisan.rating.toFixed(1)}</b>
              <span className="text-slate-500">({artisan.reviewCount})</span>
            </span>
            {artisan.proxyjob_id && (
              <ProxyJobIdBadge proxyjobId={artisan.proxyjob_id} variant="compact" />
            )}
          </div>

          {((!compact && (artisan.skills?.length ?? 0) > 0) || artisan.completedJobs > 0) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {!compact &&
                (artisan.skills ?? []).slice(0, 3).map((s) => (
                  <span key={s} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {s}
                  </span>
                ))}
              {artisan.completedJobs > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 size={12} aria-hidden="true" /> {artisan.completedJobs} prestation{artisan.completedJobs > 1 ? "s" : ""} réalisée{artisan.completedJobs > 1 ? "s" : ""}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function OfferCard({
  offer,
  artisanView = false,
  defaultOpen = false,
  onChanged,
}: {
  offer: OfferItem;
  artisanView?: boolean;
  defaultOpen?: boolean;
  onChanged?: () => void;
}) {
  const { me, refresh } = useSession();
  const currency = useCurrency();
  const currSym = currencySymbol(currency);
  const priceId = useId();
  const delayId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState("");
  const [photoView, setPhotoView] = useState(false);

  const meta = getLifecycleBadgeMeta(offer.status, offer.reviewed);
  const safeOfferImg = safeImageSrc(offer.imageUrl);

  async function apply() {
    if (busy) return;
    setError("");
    const parsedPrice = price.trim() ? Number(price) : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 50_000_000)) {
      setError("Saisissez un tarif valide positif (max 50 000 000).");
      return;
    }
    if (parsedPrice === null && !message.trim()) {
      setError("Indiquez au moins un tarif ou un message de disponibilité.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/offers/${offer.id}/apply`, {
        method: "POST",
        body: JSON.stringify({ price: parsedPrice, message }),
      });
      setPrice("");
      setMessage("");
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptProposal(proposalId: string) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${offer.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "in_progress", proposalId }),
      });
      onChanged?.();
    } catch (e) {
      setError((e as Error).message || "Impossible d'accepter cette proposition.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOffer() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${offer.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "cancelled" }),
      });
      setConfirmCancel(false);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message || "Impossible d'annuler cette demande.");
    } finally {
      setBusy(false);
    }
  }

  const offerLocation = offer.city
    ? offer.distanceKm !== null
      ? `${offer.city} · ${formatKm(offer.distanceKm)}`
      : offer.city
    : offer.distanceKm !== null
      ? formatKm(offer.distanceKm)
      : "";

  return (
    <div className="soft-card-hover p-4 sm:p-5">
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="w-full rounded-2xl text-left after:absolute after:inset-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <CategoryTile category={offer.category} tone={artisanView ? "artisan" : "client"} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="break-words font-display font-bold text-slate-900">{offer.title}</p>
                  {offer.urgent && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200/80">
                      <Zap size={11} aria-hidden="true" /> Urgent
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 break-words text-sm text-slate-600">{offer.description}</p>
              </div>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-slate-500">
              <ChevronDown size={18} aria-hidden="true" className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </span>
          </div>
        </button>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <Badge tone="gray">{offer.category}</Badge>
          {offer.budget ? <Badge tone="yellow">{formatMoney(offer.budget, currency)}</Badge> : null}
          {artisanView ? (
            <>
              {offerLocation && (
                <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                  <MapPin size={13} aria-hidden="true" className="text-artisan-600" />
                  {offerLocation}
                </span>
              )}
              <span className="text-slate-600">par {offer.clientName}</span>
              {offer.clientProxyjobId && (
                <ProxyJobIdBadge proxyjobId={offer.clientProxyjobId} variant="inline" />
              )}
              <PresenceBadge userId={offer.clientId} />
            </>
          ) : (
            <>
              {offer.city && (
                <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                  <MapPin size={13} aria-hidden="true" className="text-client-600" /> {offer.city}
                </span>
              )}
              <span className="font-semibold text-slate-600">
                {offer.proposalCount} proposition{offer.proposalCount > 1 ? "s" : ""}
              </span>
            </>
          )}
        </div>
      </div>

      {open && (
        <div className="animate-pj-fade mt-4 border-t border-slate-100 pt-4">
          {safeOfferImg && (
            <button
              type="button"
              onClick={() => setPhotoView(true)}
              aria-label={`Agrandir l'image de ${offer.title}`}
              className="mb-3.5 block aspect-video w-full overflow-hidden rounded-2xl border border-slate-100 bg-slate-100"
            >
              <img
                src={safeOfferImg}
                alt={offer.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-200 active:scale-[0.98]"
              />
            </button>
          )}
          {artisanView ? (
            offer.myProposal ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                  <CheckCircle2 size={17} aria-hidden="true" className="shrink-0" />
                  Candidature {offer.myProposal.status === "accepted" ? "acceptée" : "envoyée"}
                </div>
                {offer.myProposal.status === "accepted" && (
                  <>
                    <OfferLifecycleStepper
                      mission={{
                        ...offer,
                        acceptedArtisanId: offer.acceptedArtisanId || me?.user?.id || null,
                      }}
                      currentUid={me?.user?.id ?? ""}
                      onUpdated={() => {
                        onChanged?.();
                        void refresh();
                      }}
                    />
                    <Link
                      href={`/messagerie?with=${encodeURIComponent(offer.clientId)}`}
                      className="pj-btn flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-sm hover:bg-artisan-400"
                    >
                      <MessageCircle size={16} aria-hidden="true" /> Aller à la messagerie client
                    </Link>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={priceId} className="mb-1.5 block text-xs font-semibold text-slate-600">
                      Mon prix ({currSym})
                    </label>
                    <input
                      id={priceId}
                      type="number"
                      min={1}
                      max={50000000}
                      className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 text-base outline-none transition-all duration-200 focus:border-artisan-500 focus:bg-white focus:ring-4 focus:ring-artisan-100/80 sm:text-sm"
                      placeholder={currency === "XOF" ? "ex. 15000" : "ex. 120"}
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor={delayId} className="mb-1.5 block text-xs font-semibold text-slate-600">
                      Délai proposé
                    </label>
                    <input
                      id={delayId}
                      className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 text-base outline-none transition-all duration-200 focus:border-artisan-500 focus:bg-white focus:ring-4 focus:ring-artisan-100/80 sm:text-sm"
                      placeholder="ex. dès demain"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>
                </div>
                {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
                <button
                  type="button"
                  onClick={apply}
                  disabled={busy}
                  className="pj-btn flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-sm hover:bg-artisan-400 disabled:opacity-60"
                >
                  <Send size={15} aria-hidden="true" /> {busy ? "Envoi…" : "Postuler à cette demande"}
                </button>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {offer.status === "open" && (offer.proposals?.length ?? 0) === 0 && (
                <p className="text-sm text-slate-500">Aucune proposition pour le moment.</p>
              )}
              {offer.proposals?.map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/client/artisan?id=${encodeURIComponent(p.artisanId)}`}
                      className="flex min-w-0 items-center gap-2.5 rounded-xl transition hover:opacity-85"
                      title={`Voir le profil de ${p.artisanName}`}
                    >
                      <Avatar name={p.artisanName} size="sm" tone="artisan" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">
                            {p.artisanName}
                          </p>
                          <PresenceBadge userId={p.artisanId} />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <p className="text-xs text-slate-500">{p.activity}</p>
                          {p.artisanProxyjobId && (
                            <ProxyJobIdBadge proxyjobId={p.artisanProxyjobId} variant="inline" />
                          )}
                        </div>
                      </div>
                    </Link>
                    <div className="text-right">
                      {p.price ? <p className="text-sm font-semibold text-client-600">{formatMoney(p.price, currency)}</p> : null}
                      <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : "yellow"}>
                        {p.status === "accepted" ? "Acceptée" : p.status === "declined" ? "Déclinée" : "En attente"}
                      </Badge>
                    </div>
                  </div>
                  {p.message && <p className="mt-2 text-xs leading-relaxed text-slate-600">“{p.message}”</p>}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {offer.status === "open" && p.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => acceptProposal(p.id)}
                        disabled={busy}
                        className="pj-btn min-h-11 rounded-xl bg-client-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-client-700 disabled:opacity-60"
                      >
                        {busy ? "Validation…" : "Accepter cette proposition"}
                      </button>
                    )}
                    {p.status === "accepted" && (
                      <Link
                        href={`/messagerie?with=${encodeURIComponent(p.artisanId)}`}
                        className="pj-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-client-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-client-700"
                      >
                        <MessageCircle size={15} aria-hidden="true" /> Messagerie avec {p.artisanName}
                      </Link>
                    )}
                    <Link
                      href={`/client/artisan?id=${encodeURIComponent(p.artisanId)}`}
                      className="pj-interactive inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                    >
                      Voir le profil
                    </Link>
                  </div>
                </div>
              ))}
              {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
              {offer.status !== "open" && offer.status !== "cancelled" && (
                <OfferLifecycleStepper
                  mission={offer}
                  currentUid={me?.user?.id ?? ""}
                  onUpdated={() => {
                    onChanged?.();
                    void refresh();
                  }}
                />
              )}
              {(offer.status === "open" || offer.status === "in_progress") && (
                confirmCancel ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50/80 p-3 text-xs">
                    <span className="font-semibold text-red-700">Confirmer l&apos;annulation de cette demande ?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={cancelOffer}
                        disabled={busy}
                        className="pj-btn min-h-11 rounded-xl bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        Oui, annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(false)}
                        className="pj-interactive min-h-11 rounded-xl bg-white px-3.5 py-2 font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        Conserver
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    disabled={busy}
                    className="pj-interactive flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50/70 px-4 py-2.5 text-xs font-semibold text-red-700 hover:-translate-y-0.5 hover:bg-red-100/70 disabled:opacity-60"
                  >
                    <XCircle size={15} aria-hidden="true" /> Annuler cette demande
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}

      {photoView && safeOfferImg && (
        <Lightbox images={[{ src: safeOfferImg, alt: offer.title }]} onClose={() => setPhotoView(false)} />
      )}
    </div>
  );
}
