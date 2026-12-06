"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { Badge } from "@/components/ui";
import type { OfferItem, OfferStatus } from "@/lib/types";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";

const STEPS = [
  "Demande",
  "Prestataire",
  "En cours",
  "Déclarée",
  "Validée",
  "Évaluée",
] as const;

export function getLifecycleBadgeMeta(
  status: OfferStatus,
  reviewed?: boolean
): { label: string; tone: "gray" | "blue" | "yellow" | "green" | "red"; step: number } {
  if (status === "open") return { label: "Ouverte", tone: "green", step: 1 };
  if (status === "in_progress") return { label: "En cours", tone: "blue", step: 3 };
  if (status === "pending_validation") return { label: "En attente de validation", tone: "yellow", step: 4 };
  if (status === "disputed") return { label: "Problème signalé", tone: "red", step: 4 };
  if (status === "completed") {
    return reviewed
      ? { label: "Prestation validée", tone: "green", step: 6 }
      : { label: "Prestation validée", tone: "green", step: 5 };
  }
  return { label: "Annulée", tone: "red", step: 0 };
}

type MissionSlice = Pick<
  OfferItem,
  | "id"
  | "clientId"
  | "clientName"
  | "title"
  | "status"
  | "acceptedArtisanId"
  | "acceptedArtisanName"
  | "acceptedPrice"
  | "issueReason"
  | "reviewed"
  | "myReview"
>;

export function OfferLifecycleStepper({
  mission,
  currentUid,
  compact = false,
  onUpdated,
}: {
  mission: MissionSlice;
  currentUid: string;
  compact?: boolean;
  onUpdated?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueText, setIssueText] = useState("");
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const isClient = currentUid === mission.clientId;
  const isArtisan = Boolean(mission.acceptedArtisanId && currentUid === mission.acceptedArtisanId && !isClient);
  const meta = getLifecycleBadgeMeta(mission.status, mission.reviewed);

  async function declareDone() {
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${mission.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "pending_validation" }),
      });
      onUpdated?.();
    } catch (e) {
      setError((e as Error).message || "Impossible de déclarer la prestation terminée.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCompleted() {
    setError("");
    setBusy(true);
    try {
      await api(`/api/offers/${mission.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      });
      setShowIssueForm(false);
      onUpdated?.();
    } catch (e) {
      setError((e as Error).message || "Impossible de confirmer la fin du travail.");
    } finally {
      setBusy(false);
    }
  }

  async function reportProblem() {
    setError("");
    if (issueText.trim().length < 4) {
      setError("Précisez brièvement le problème constaté (au moins 4 caractères).");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/offers/${mission.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "disputed", reason: issueText.trim() }),
      });
      setIssueText("");
      setShowIssueForm(false);
      onUpdated?.();
    } catch (e) {
      setError((e as Error).message || "Impossible de signaler le problème.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReview() {
    if (!mission.acceptedArtisanId) return;
    setError("");
    setBusy(true);
    try {
      await api("/api/reviews", {
        method: "POST",
        body: JSON.stringify({
          artisanId: mission.acceptedArtisanId,
          offerId: mission.id,
          rating,
          comment: comment.trim(),
        }),
      });
      setComment("");
      setShowReviewForm(false);
      onUpdated?.();
    } catch (e) {
      setError((e as Error).message || "Impossible de publier l'avis.");
    } finally {
      setBusy(false);
    }
  }

  if (mission.status === "open" || mission.status === "cancelled") {
    return null;
  }

  return (
    <div
      className={`rounded-2xl border p-3.5 ${
        mission.status === "disputed"
          ? "border-red-200 bg-red-50/70"
          : mission.status === "pending_validation"
            ? "border-artisan-300 bg-artisan-50/80"
            : mission.status === "completed"
              ? "border-emerald-200 bg-emerald-50/70"
              : "border-client-100 bg-client-50/50"
      }`}
    >
      {/* En-tête statut */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {!compact && (
            <p className="truncate text-xs font-extrabold text-slate-900">{mission.title}</p>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {mission.acceptedPrice ? (
              <span className="text-[11px] font-bold text-slate-600">{mission.acceptedPrice} €</span>
            ) : null}
          </div>
        </div>
        <span className="text-[11px] font-bold text-slate-500">
          Étape {meta.step}/6
        </span>
      </div>

      {/* Barre visuelle des 6 étapes */}
      <ol aria-label="Cycle de vie de la prestation" className="mt-3 grid grid-cols-6 gap-1">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          const reached = meta.step >= stepNum;
          const isCurrent = meta.step === stepNum;
          return (
            <li key={label} className="min-w-0">
              <div
                className={`h-1.5 w-full rounded-full transition-colors ${
                  mission.status === "disputed" && isCurrent
                    ? "bg-red-500"
                    : reached
                      ? mission.status === "completed"
                        ? "bg-emerald-500"
                        : isArtisan
                          ? "bg-artisan-500"
                          : "bg-client-600"
                      : "bg-slate-200"
                }`}
              />
              <p
                className={`mt-1 truncate text-[10px] font-semibold ${
                  isCurrent ? "text-slate-900" : reached ? "text-slate-600" : "text-slate-400"
                }`}
              >
                {label}
              </p>
            </li>
          );
        })}
      </ol>

      {/* Motif de problème signalé */}
      {mission.status === "disputed" && mission.issueReason && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-red-200 bg-white/90 px-3 py-2 text-xs text-red-700">
          <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            <b>Problème signalé :</b> {mission.issueReason}
          </span>
        </div>
      )}

      {/* Actions selon le rôle (Artisan vs Client) */}
      {isArtisan && (mission.status === "in_progress" || mission.status === "disputed") && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-slate-600">
            {mission.status === "disputed"
              ? "Après correction avec le client, déclarez à nouveau la fin de la prestation."
              : "Une fois le travail terminé, signalez-le pour validation par le client."}
          </p>
          <button
            type="button"
            onClick={declareDone}
            disabled={busy}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-artisan-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60 sm:text-sm"
          >
            <CheckCircle2 size={16} aria-hidden="true" />
            {busy ? "Envoi…" : "Déclarer la prestation terminée"}
          </button>
        </div>
      )}

      {isArtisan && mission.status === "pending_validation" && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs font-semibold text-amber-800 ring-1 ring-artisan-300/70">
          <Clock size={14} aria-hidden="true" className="shrink-0" />
          <span>En attente de validation par {mission.clientName || "le client"}.</span>
        </div>
      )}

      {isClient && (mission.status === "pending_validation" || mission.status === "in_progress" || mission.status === "disputed") && (
        <div className="mt-3 space-y-2.5">
          {mission.status === "pending_validation" && (
            <p className="text-xs font-semibold text-amber-900">
              {mission.acceptedArtisanName || "Le jobeur"} a déclaré le travail terminé. Vérifiez et confirmez :
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={confirmCompleted}
              disabled={busy}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              {busy ? "Validation…" : "Confirmer que la prestation est terminée"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowIssueForm((v) => !v);
                setError("");
              }}
              disabled={busy}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2.5 text-xs font-bold text-red-600 transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <ShieldAlert size={15} aria-hidden="true" />
              Signaler un problème
            </button>
          </div>

          {showIssueForm && (
            <div className="animate-pj-fade space-y-2 rounded-xl border border-red-200 bg-white p-3">
              <label className="block text-xs font-bold text-slate-700">
                Décrivez le problème constaté (travail incomplet ou non conforme)
              </label>
              <textarea
                rows={2}
                value={issueText}
                onChange={(e) => setIssueText(e.target.value)}
                placeholder="Ex. Il reste une fuite sous le siphon…"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-900 outline-none focus:border-red-400 focus:bg-white sm:text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIssueForm(false)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={reportProblem}
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                >
                  {busy ? "Envoi…" : "Envoyer au jobeur"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Étape 6 : Évaluation du prestataire par le client */}
      {isClient && mission.status === "completed" && !mission.reviewed && mission.acceptedArtisanId && (
        <div className="mt-3 space-y-2.5">
          {!showReviewForm ? (
            <button
              type="button"
              onClick={() => setShowReviewForm(true)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-artisan-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-xs transition-transform active:scale-[0.98]"
            >
              <Star size={15} aria-hidden="true" className="fill-slate-950" />
              Attribuer une note et laisser un avis
            </button>
          ) : (
            <div className="animate-pj-fade space-y-2.5 rounded-xl border border-artisan-300 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-800">Votre note</p>
                <div className="flex items-center gap-1" role="radiogroup" aria-label="Note sur 5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`${n} étoile${n > 1 ? "s" : ""}`}
                      aria-checked={rating === n}
                      role="radio"
                      className="flex h-9 w-9 items-center justify-center rounded-lg transition-transform active:scale-90"
                    >
                      <Star
                        size={18}
                        className={n <= rating ? "fill-artisan-500 text-artisan-500" : "text-slate-300"}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Laissez un commentaire sur la prestation (ponctualité, qualité…)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-slate-900 outline-none focus:border-client-500 focus:bg-white sm:text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReviewForm(false)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
                >
                  Plus tard
                </button>
                <button
                  type="button"
                  onClick={submitReview}
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-client-600 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                >
                  {busy ? "Publication…" : "Publier l'avis"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {mission.status === "completed" && mission.reviewed && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-xl bg-white/80 px-3 py-2 text-xs font-bold text-emerald-700">
          <Sparkles size={14} aria-hidden="true" />
          <span>
            Prestation validée &amp; évaluée
            {mission.myReview?.rating ? ` (${mission.myReview.rating}/5)` : ""}
          </span>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
