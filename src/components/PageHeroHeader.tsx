"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, type LucideIcon } from "lucide-react";

export type PageHeroTone = "client" | "artisan" | "settings";

export function PageHeroHeader({
  title,
  subtitle,
  icon: Icon,
  tone = "client",
  badge,
  backHref,
  backLabel = "Retour",
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  tone?: PageHeroTone;
  badge?: ReactNode;
  backHref?: string;
  backLabel?: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const router = useRouter();

  const surfaceCls =
    tone === "artisan"
      ? "bg-gradient-to-br from-artisan-300 via-artisan-500 to-artisan-400 text-slate-950 shadow-[var(--shadow-float-artisan)]"
      : tone === "settings"
        ? "bg-gradient-to-br from-slate-800 via-slate-900 to-client-900 text-white shadow-[var(--shadow-float)]"
        : "bg-gradient-to-br from-client-600 via-client-700 to-client-800 text-white shadow-[var(--shadow-float-client)]";

  const iconBoxCls =
    tone === "artisan"
      ? "bg-slate-950/12 text-slate-950 ring-1 ring-slate-950/15"
      : "bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-xs";

  const subtitleCls =
    tone === "artisan" ? "text-slate-900/80" : tone === "settings" ? "text-slate-300" : "text-client-100/95";

  const backBtnCls =
    tone === "artisan"
      ? "bg-slate-950/10 text-slate-950 ring-1 ring-slate-950/15 hover:bg-slate-950/20"
      : "bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-xs hover:bg-white/25";

  const orb1Cls = tone === "artisan" ? "bg-white/30" : "bg-white/10";
  const orb2Cls = tone === "artisan" ? "bg-amber-700/15" : "bg-artisan-400/20";

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    if (backHref) router.push(backHref);
  }

  return (
    <header className={`relative overflow-hidden rounded-3xl p-4 sm:p-5 ${surfaceCls}`}>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full blur-2xl ${orb1Cls}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-10 left-1/3 h-28 w-28 rounded-full blur-2xl ${orb2Cls}`}
      />

      <div className="relative flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {backHref && (
            <button
              type="button"
              onClick={handleBack}
              aria-label={backLabel}
              className={`pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${backBtnCls}`}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
          )}
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${iconBoxCls}`}
          >
            <Icon size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-xl font-bold tracking-tight sm:text-2xl">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle && (
              <p className={`mt-0.5 truncate text-xs font-medium sm:text-sm ${subtitleCls}`}>
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
      </div>

      {children && <div className="relative mt-4">{children}</div>}
    </header>
  );
}
