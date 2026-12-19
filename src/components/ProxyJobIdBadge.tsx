"use client";

import { useState, type MouseEvent } from "react";
import { Check, Copy, Fingerprint } from "lucide-react";
import { isValidProxyjobId } from "@/lib/proxyjob-id";

type ProxyJobIdBadgeProps = {
  proxyjobId?: string | null;
  variant?: "card" | "compact" | "inverted" | "inline";
  label?: string;
  className?: string;
};

export function ProxyJobIdBadge({
  proxyjobId,
  variant = "card",
  label = "IDENTIFIANT PROXYJOB",
  className = "",
}: ProxyJobIdBadgeProps) {
  const [copied, setCopied] = useState(false);

  const safeId = isValidProxyjobId(proxyjobId) ? proxyjobId : null;
  if (!safeId) return null;

  async function handleCopy(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!safeId) return;
    const prevFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    let copiedOk = false;

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(safeId);
        copiedOk = true;
      } catch {
        copiedOk = false;
      }
    }

    if (!copiedOk && typeof document !== "undefined") {
      try {
        const el = document.createElement("textarea");
        el.value = safeId;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        el.style.left = "-9999px";
        document.body.appendChild(el);
        el.select();
        el.setSelectionRange(0, safeId.length);
        copiedOk = document.execCommand("copy");
        document.body.removeChild(el);
      } catch {
        copiedOk = false;
      } finally {
        if (prevFocused && typeof prevFocused.focus === "function" && prevFocused.isConnected) {
          prevFocused.focus();
        }
      }
    }

    if (copiedOk) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  }

  const liveFeedback = (
    <span className="sr-only" aria-live="polite">
      {copied ? `${safeId} copié dans le presse-papiers` : ""}
    </span>
  );

  if (variant === "inline") {
    return (
      <span
        className={`relative z-10 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-slate-200/90 bg-slate-50/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ${className}`}
      >
        {liveFeedback}
        <span className="font-sans tabular-nums tracking-wide text-slate-900">{safeId}</span>
        <button
          type="button"
          onClick={handleCopy}
          title={`Copier ${safeId}`}
          aria-label={`Copier l'identifiant ${safeId}`}
          className="relative inline-flex min-h-8 items-center justify-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-client-600 transition-colors duration-200 after:absolute after:-inset-x-1 after:-inset-y-1.5 hover:bg-client-100/70"
        >
          {copied ? (
            <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
          ) : (
            <Copy aria-hidden="true" className="h-3 w-3" />
          )}
          <span>{copied ? "Copié" : "Copier"}</span>
        </button>
      </span>
    );
  }

  if (variant === "compact") {
    return (
      <div
        className={`relative z-10 inline-flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2.5 py-1.5 text-xs ${className}`}
      >
        {liveFeedback}
        <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-600">
          ID ProxyJob
        </span>
        <span className="font-sans tabular-nums text-xs font-semibold tracking-wider text-slate-900">
          {safeId}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copier l'identifiant ${safeId}`}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11px] font-semibold text-client-600 shadow-xs ring-1 ring-slate-200 transition-[color,background-color,transform] duration-200 hover:bg-client-50 active:scale-95"
        >
          {copied ? (
            <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
          ) : (
            <Copy aria-hidden="true" className="h-3 w-3" />
          )}
          <span>{copied ? "Copié" : "Copier"}</span>
        </button>
      </div>
    );
  }

  if (variant === "inverted") {
    return (
      <div
        className={`relative z-10 inline-flex max-w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-white backdrop-blur-sm ${className}`}
      >
        {liveFeedback}
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-client-100/90">
            {label}
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 font-sans tabular-nums text-sm font-semibold tracking-wider text-white sm:text-base">
            <Fingerprint aria-hidden="true" className="h-4 w-4 shrink-0 text-artisan-500" />
            <span>{safeId}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copier l'identifiant ${safeId}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-client-600 shadow-xs transition-[color,background-color,transform] duration-200 hover:bg-client-50 active:scale-95"
        >
          {copied ? (
            <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span>{copied ? "Copié" : "Copier"}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/90 px-4 py-3 ${className}`}
    >
      {liveFeedback}
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">
          {label}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 font-sans tabular-nums text-sm font-semibold tracking-wider text-slate-900 sm:text-base">
          <Fingerprint aria-hidden="true" className="h-4 w-4 shrink-0 text-client-600" />
          <span>{safeId}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copier l'identifiant ${safeId}`}
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs transition-[color,background-color,border-color,transform] duration-200 hover:border-client-300 hover:bg-client-50 hover:text-client-600 active:scale-95"
      >
        {copied ? (
          <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
        ) : (
          <Copy aria-hidden="true" className="h-3.5 w-3.5 text-client-600" />
        )}
        <span>{copied ? "Copié" : "Copier"}</span>
      </button>
    </div>
  );
}
