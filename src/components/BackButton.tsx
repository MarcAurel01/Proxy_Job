"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * Bouton retour accessible (>= 44x44px) qui revient à la page précédente si
 * l'historique existe dans la session, sinon vers `fallbackHref`.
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
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-700 shadow-xs transition-transform duration-150 hover:bg-slate-50 active:scale-95"
    >
      <ArrowLeft size={19} />
    </button>
  );
}
