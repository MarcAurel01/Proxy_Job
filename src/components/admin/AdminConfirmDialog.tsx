"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Loader2, ShieldAlert, X } from "lucide-react";

export interface AdminConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "primary" | "warning" | "danger";
  requireReason?: boolean;
  reasonLabel?: string;
  reasonMinLength?: number;
  expectedPhrase?: string;
  onCancel: () => void;
  onConfirm: (payload: { reason: string; confirmationPhrase: string }) => Promise<void> | void;
}

/**
 * Boîte de dialogue native `<dialog>` accessible avec gestion du focus,
 * saisie obligatoire du motif d'audit et confirmation renforcée pour actions critiques.
 */
export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = "primary",
  requireReason = true,
  reasonLabel = "Motif officiel (journalisé dans l'audit)",
  reasonMinLength = 5,
  expectedPhrase,
  onCancel,
  onConfirm,
}: AdminConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setReason("");
      setPhrase("");
      setError(null);
      setSubmitting(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleDialogClose() {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = "";
    if (!submitting && open) onCancel();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanReason = reason.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
    if (requireReason && cleanReason.length < reasonMinLength) {
      setError(`Veuillez saisir un motif explicite d'au moins ${reasonMinLength} caractères.`);
      return;
    }
    if (expectedPhrase && phrase.trim() !== expectedPhrase) {
      setError(`Saisissez exactement : ${expectedPhrase}`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConfirm({
        reason: cleanReason,
        confirmationPhrase: phrase.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "L'opération a échoué.");
    } finally {
      setSubmitting(false);
    }
  }

  const badgeStyles =
    tone === "danger"
      ? "bg-rose-50 text-rose-700 border-rose-200"
      : tone === "warning"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-client-50 text-client-700 border-client-200";

  const confirmBtnStyles =
    tone === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : tone === "warning"
        ? "bg-amber-600 hover:bg-amber-700 text-white"
        : "bg-client-600 hover:bg-client-700 text-white";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${badgeStyles}`}
            >
              {tone === "danger" ? (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h1 id={titleId} className="font-display text-lg font-bold text-slate-900">
                {title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onCancel()}
            aria-label="Fermer la fenêtre de confirmation"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <label htmlFor={`${titleId}-reason`} className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              {reasonLabel}
            </label>
            <textarea
              id={`${titleId}-reason`}
              rows={3}
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Expliquez la décision pour le journal d'audit..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-client-500 focus:bg-white"
            />
          </div>
        )}

        {expectedPhrase && (
          <div className="space-y-1.5 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
            <label htmlFor={`${titleId}-phrase`} className="block text-xs font-semibold text-rose-800">
              Confirmation renforcée — recopiez exactement :{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-sans tabular-nums text-[11px] text-rose-700 ring-1 ring-rose-200">
                {expectedPhrase}
              </code>
            </label>
            <input
              id={`${titleId}-phrase`}
              type="text"
              required
              autoComplete="off"
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder={expectedPhrase}
              className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 font-sans tabular-nums text-xs text-slate-900"
            />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus={tone === "danger"}
            disabled={submitting}
            onClick={() => onCancel()}
            className="pj-btn rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`pj-btn rounded-2xl px-4 py-2.5 text-sm font-semibold ${confirmBtnStyles}`}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
