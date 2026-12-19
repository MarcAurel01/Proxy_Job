"use client";

import { useEffect } from "react";
import { AlertCircle, Home, RotateCcw } from "lucide-react";
import { clearCachedMe } from "@/lib/api-client";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error("ProxyJob route error:", error);
    }
  }, [error]);

  return (
    <main id="main-content" className="flex min-h-dvh flex-col items-center justify-center bg-[var(--surface-canvas)] px-4 py-8 text-center sm:px-6">
      <div className="soft-card animate-pj-slide w-full max-w-md p-6 sm:p-8">
        <span aria-hidden="true" className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-red-700 ring-1 ring-red-100">
          <AlertCircle size={32} />
        </span>
        <h1 className="mt-5 font-display text-xl font-bold tracking-tight text-slate-900">
          Oups, une erreur est survenue
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Un problème technique a empêché l&apos;affichage de cette page. Rechargez l&apos;application pour continuer.
        </p>
        {process.env.NODE_ENV !== "production" && error.message && (
          <p className="mt-3 rounded-2xl bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{error.message}</p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              clearCachedMe();
              reset();
            }}
            className="pj-btn flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-client-700"
          >
            <RotateCcw size={16} aria-hidden="true" /> Réessayer
          </button>
          <button
            type="button"
            onClick={() => {
              clearCachedMe();
              window.location.href = "/";
            }}
            className="pj-interactive flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-6 py-3 text-sm font-semibold text-slate-700 shadow-xs hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-sm"
          >
            <Home size={16} aria-hidden="true" /> Accueil
          </button>
        </div>
      </div>
    </main>
  );
}
