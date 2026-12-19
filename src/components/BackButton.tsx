"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * Bouton retour accessible (>= 44x44px) qui revient en arrière uniquement
 * si le référent appartient à l'application, sinon vers `fallbackHref`.
 */
export function BackButton({
  fallbackHref = "/bienvenue",
  label = "Retour",
}: {
  fallbackHref?: string;
  label?: string;
}) {
  const router = useRouter();

  function handleBack() {
    if (typeof window !== "undefined") {
      const sameOriginRef =
        !document.referrer || document.referrer.startsWith(window.location.origin);
      if (sameOriginRef && window.history.length > 1) {
        router.back();
        return;
      }
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-700 shadow-xs hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-sm"
    >
      <ArrowLeft size={19} aria-hidden="true" />
    </button>
  );
}
