"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { emojiFor } from "@/lib/constants";
import { formatKm } from "@/lib/distance";
import { Avatar, Stars, Badge } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import type { ArtisanListItem, OfferItem } from "@/lib/types";
import {
  Heart,
  MapPin,
  ChevronDown,
  ChevronUp,
  Send,
  CheckCircle2,
  Zap,
  Building2,
} from "lucide-react";

export function ArtisanCard({
  artisan,
  compact = false,
}: {
  artisan: ArtisanListItem;
  compact?: boolean;
}) {
  const [fav, setFav] = useState(artisan.isFavorite);
  const [favError, setFavError] = useState("");

  async function toggleFav(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setFavError("");
    try {
      const r = await api<{ favorite: boolean }>("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ artisanId: artisan.id }),
      });
      setFav(r.favorite);
    } catch (ex) {
      setFavError((ex as Error).message || "Impossible de mettre à jour les favoris.");
    }
  }

  return (
    <Link
      href={`/client/artisan/${artisan.id}`}
      className="block rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition active:scale-[0.98]"
    >
      <div className="flex items-start gap-3">
        <Avatar name={artisan.name} src={artisan.avatar} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-bold text-gray-900">{artisan.name}</p>
            <button
              type="button"
              onClick={toggleFav}
              aria-pressed={fav}
              aria-label={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-300 transition active:scale-90"
            >
              <Heart size={20} className={fav ? "fill-red-500 text-red-500" : ""} />
            </button>
          </div>
          {favError && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{favError}</p>}
          <p className="flex items-center gap-1 text-sm text-gray-500">
            <span>{emojiFor(artisan.activity)}</span>
            <span className="font-semibold text-gray-700">{artisan.activity}</span>
            {artisan.entityType === "entreprise" && artisan.companyName && (
              <span className="flex items-center gap-0.5 text-xs text-gray-400">
                <Building2 size={12} /> {artisan.companyName}
              </span>
            )}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <MapPin size={13} className="text-client-500" /> {formatKm(artisan.distanceKm)}
            </span>
            <span className="flex items-center gap-1">
              <Stars value={artisan.rating} size={13} />
              <b className="text-gray-700">{artisan.rating.toFixed(1)}</b>
              <span>({artisan.reviewCount})</span>
            </span>
          </div>
          {!compact && (
            <div className="mt-2 flex flex-wrap gap-1">
              {(artisan.skills ?? []).slice(0, 3).map((s) => (
                <span key={s} className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                  {s}
                </span>
              ))}
              {artisan.completedJobs > 0 && (
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                  ✓ {artisan.completedJobs} prestations
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

const STATUS_META: Record<string, { label: string; tone: "gray" | "blue" | "yellow" | "green" | "red" }> = {
  open: { label: "Ouverte", tone: "green" },
  in_progress: { label: "En cours", tone: "blue" },
  completed: { label: "Terminée", tone: "gray" },
  cancelled: { label: "Annulée", tone: "red" },
};

export function OfferCard({
  offer,
  artisanView = false,
  onChanged,
}: {
  offer: OfferItem;
  artisanView?: boolean;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photoView, setPhotoView] = useState(false);

  const meta = STATUS_META[offer.status] ?? STATUS_META.open;

  async function apply() {
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${offer.id}/apply`, {
        method: "POST",
        body: JSON.stringify({ price: price ? Number(price) : null, message }),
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

  async function complete() {
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${offer.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      });
      onChanged?.();
    } catch (e) {
      setError((e as Error).message || "Impossible de terminer cette demande.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <button onClick={() => setOpen(!open)} className="w-full text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg">{emojiFor(offer.category)}</span>
              <p className="font-bold text-gray-900">{offer.title}</p>
              {offer.urgent && (
                <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                  <Zap size={11} /> Urgent
                </span>
              )}
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-gray-500">{offer.description}</p>
          </div>
          <ChevronDown size={18} className={`mt-1 shrink-0 text-gray-400 transition ${open ? "rotate-180" : ""}`} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <Badge tone="gray">{offer.category}</Badge>
          {offer.budget ? <Badge tone="yellow">{offer.budget} €</Badge> : null}
          {artisanView ? (
            <>
              <span className="flex items-center gap-1">
                <MapPin size={13} className="text-client-500" /> {formatKm(offer.distanceKm ?? 0)}
              </span>
              <span>par {offer.clientName}</span>
            </>
          ) : (
            <span>
              {offer.proposalCount} proposition{offer.proposalCount > 1 ? "s" : ""}
            </span>
          )}
        </div>
      </button>

      {open && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          {offer.imageUrl && (
            <button type="button" onClick={() => setPhotoView(true)} className="block w-full">
              <img
                src={offer.imageUrl}
                alt={offer.title}
                loading="lazy"
                className="mb-3 max-h-56 w-full rounded-xl border border-gray-100 object-cover transition active:scale-[0.98]"
              />
            </button>
          )}
          {artisanView ? (
            offer.myProposal ? (
              <div className="rounded-xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-700">
                <CheckCircle2 size={16} className="mr-1 inline" />
                Candidature {offer.myProposal.status === "accepted" ? "acceptée 🎉" : "envoyée"}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-600">Mon prix (€)</label>
                    <input
                      type="number"
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-client-500"
                      placeholder="ex. 120"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-600">Délai</label>
                    <input
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-client-500"
                      placeholder="ex. dès demain"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>
                </div>
                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
                <button
                  onClick={apply}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-artisan-500 px-4 py-3 text-sm font-bold text-gray-900 transition active:scale-95 disabled:opacity-60"
                >
                  <Send size={15} /> Postuler à cette demande
                </button>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {offer.status === "open" && (offer.proposals?.length ?? 0) === 0 && (
                <p className="text-sm text-gray-400">Aucune proposition pour le moment.</p>
              )}
              {offer.proposals?.map((p) => (
                <div key={p.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Avatar name={p.artisanName} size="sm" />
                      <div>
                        <p className="text-sm font-bold text-gray-900">{p.artisanName}</p>
                        <p className="text-xs text-gray-500">{p.activity}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      {p.price ? <p className="text-sm font-bold text-client-700">{p.price} €</p> : null}
                      <Badge tone={p.status === "accepted" ? "green" : p.status === "declined" ? "red" : "yellow"}>
                        {p.status === "accepted" ? "Acceptée" : p.status === "declined" ? "Déclinée" : "En attente"}
                      </Badge>
                    </div>
                  </div>
                  {p.message && <p className="mt-2 text-xs leading-relaxed text-gray-600">“{p.message}”</p>}
                  {offer.status === "open" && p.status === "pending" && (
                    <button
                      onClick={() => acceptProposal(p.id)}
                      disabled={busy}
                      className="mt-2 rounded-xl bg-client-600 px-4 py-2 text-xs font-bold text-white transition active:scale-95"
                    >
                      Accepter cette proposition
                    </button>
                  )}
                </div>
              ))}
              {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
              {offer.status === "in_progress" && (
                <button
                  onClick={complete}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-sm font-bold text-white transition active:scale-95 disabled:opacity-60"
                >
                  <CheckCircle2 size={16} /> Marquer comme terminée
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {photoView && offer.imageUrl && (
        <Lightbox images={[{ src: offer.imageUrl, alt: offer.title }]} onClose={() => setPhotoView(false)} />
      )}
    </div>
  );
}
