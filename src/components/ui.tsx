"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Droplets,
  Hammer,
  Heart,
  Laptop,
  Package,
  Paintbrush,
  Ruler,
  Scissors,
  Sparkles,
  Star,
  Trees,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { categoryIconKey, type CategoryIconKey } from "@/lib/constants";
import { AvatarPresenceDot } from "@/components/PresenceBadge";
import { safeImageSrc } from "@/lib/validation";

const CATEGORY_ICON_MAP: Record<CategoryIconKey, LucideIcon> = {
  droplets: Droplets,
  zap: Zap,
  hammer: Hammer,
  paintbrush: Paintbrush,
  trees: Trees,
  sparkles: Sparkles,
  scissors: Scissors,
  ruler: Ruler,
  laptop: Laptop,
  package: Package,
  book: BookOpen,
  heart: Heart,
  wrench: Wrench,
};

export function CategoryIcon({
  category,
  size = 16,
  className = "",
}: {
  category?: string | null;
  size?: number;
  className?: string;
}) {
  const Icon = CATEGORY_ICON_MAP[categoryIconKey(category)] ?? Wrench;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

export function CategoryTile({
  category,
  tone = "client",
  size = "md",
}: {
  category?: string | null;
  tone?: "client" | "artisan" | "neutral";
  size?: "sm" | "md";
}) {
  const toneCls =
    tone === "artisan"
      ? "bg-artisan-100 text-artisan-700 ring-1 ring-artisan-200/80"
      : tone === "client"
      ? "bg-client-50 text-client-600 ring-1 ring-client-100"
      : "bg-slate-100 text-slate-600 ring-1 ring-slate-200/70";
  const boxCls = size === "sm" ? "h-8 w-8 rounded-xl" : "h-10 w-10 rounded-2xl";
  return (
    <span className={`flex shrink-0 items-center justify-center ${boxCls} ${toneCls}`}>
      <CategoryIcon category={category} size={size === "sm" ? 15 : 18} />
    </span>
  );
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function Avatar({
  name,
  src,
  size = "md",
  className = "",
  tone = "client",
  presenceUserId,
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  tone?: "client" | "artisan";
  presenceUserId?: string | null;
}) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  const sizes = {
    sm: "h-9 w-9 text-xs",
    md: "h-11 w-11 text-sm",
    lg: "h-14 w-14 text-lg",
    xl: "h-20 w-20 text-2xl",
  };
  const pxSizes = { sm: 36, md: 44, lg: 56, xl: 80 };
  const safeSrc = safeImageSrc(src);
  const grad =
    tone === "artisan"
      ? "bg-gradient-to-br from-artisan-400 to-artisan-600 text-slate-950"
      : "bg-gradient-to-br from-client-600 to-client-500 text-white";

  const avatarEl =
    safeSrc && !broken ? (
      <img
        src={safeSrc}
        alt={name}
        width={pxSizes[size]}
        height={pxSizes[size]}
        loading="lazy"
        onError={() => setBroken(true)}
        className={`${sizes[size]} shrink-0 rounded-full object-cover ring-2 ring-white shadow-xs ${className}`}
      />
    ) : (
      <div
        className={`${sizes[size]} flex shrink-0 items-center justify-center rounded-full ${grad} font-semibold shadow-xs ${className}`}
      >
        {initials(name)}
      </div>
    );

  if (!presenceUserId) return avatarEl;

  return (
    <span className="relative inline-flex shrink-0">
      {avatarEl}
      <AvatarPresenceDot userId={presenceUserId} size={size} />
    </span>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Note ${value.toFixed(1)} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          aria-hidden="true"
          className={
            i <= Math.round(value)
              ? "fill-artisan-500 text-artisan-600"
              : "fill-slate-200 text-slate-400"
          }
        />
      ))}
    </span>
  );
}

/**
 * Sélecteur d'étoiles accessible conforme WAI-ARIA radiogroup
 * (tabindex itinérant + flèches clavier gauche/droite/haut/bas).
 */
export function StarRatingInput({
  value,
  onChange,
  size = 24,
  label = "Note sur 5",
}: {
  value: number;
  onChange: (rating: number) => void;
  size?: number;
  label?: string;
}) {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function selectAndFocus(next: number) {
    const clamped = Math.max(1, Math.min(5, next));
    onChange(clamped);
    btnRefs.current[clamped - 1]?.focus();
  }

  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          ref={(el) => {
            btnRefs.current[n - 1] = el;
          }}
          type="button"
          role="radio"
          aria-label={`Note ${n} sur 5`}
          aria-checked={value === n}
          tabIndex={value === n ? 0 : -1}
          onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              selectAndFocus(n === 5 ? 1 : n + 1);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              selectAndFocus(n === 1 ? 5 : n - 1);
            }
          }}
          className="flex h-11 w-11 items-center justify-center rounded-2xl transition-transform hover:bg-artisan-50 active:scale-90"
        >
          <Star
            size={size}
            aria-hidden="true"
            className={n <= value ? "fill-artisan-500 text-artisan-600" : "text-slate-400"}
          />
        </button>
      ))}
    </div>
  );
}

export function Badge({
  children,
  tone = "gray",
}: {
  children: ReactNode;
  tone?: "gray" | "blue" | "yellow" | "green" | "red";
}) {
  const tones = {
    gray: "bg-slate-100 text-slate-700",
    blue: "bg-client-50 text-client-700 ring-1 ring-client-200/70",
    yellow: "bg-artisan-100 text-amber-900 ring-1 ring-artisan-300/70",
    green: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80",
    red: "bg-red-50 text-red-700 ring-1 ring-red-200/80",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Spinner({
  label = "Chargement…",
  tone = "client",
}: {
  label?: string;
  tone?: "client" | "artisan";
}) {
  const ringTone = tone === "artisan" ? "border-t-artisan-500" : "border-t-client-600";
  const accentSoft = tone === "artisan" ? "bg-artisan-100/80 text-amber-900" : "bg-client-50 text-client-700";
  return (
    <div role="status" className="animate-pj-fade mx-auto flex max-w-4xl flex-col gap-5 py-8">
      <div className="flex items-center justify-center">
        <div className={`inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-semibold shadow-xs ${accentSoft}`}>
          <span
            aria-hidden="true"
            className={`h-4 w-4 animate-spin rounded-full border-2 border-white/70 ${ringTone}`}
          />
          <span>{label}</span>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="soft-card p-5">
            <div className="flex items-start gap-3.5">
              <div className="pj-skeleton h-12 w-12 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-2.5 py-0.5">
                <div className="pj-skeleton h-4 w-3/5 rounded-lg" />
                <div className="pj-skeleton h-3 w-2/5 rounded-lg" />
                <div className="pj-skeleton h-3 w-4/5 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Squelette de chargement pour listes de cartes (évite les sauts de mise en page).
 */
export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="Chargement en cours" className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="soft-card p-5">
          <div className="flex items-start gap-3.5">
            <div className="pj-skeleton h-14 w-14 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2.5 py-1">
              <div className="pj-skeleton h-4 w-1/2 rounded-lg" />
              <div className="pj-skeleton h-3 w-1/3 rounded-lg" />
              <div className="pj-skeleton h-3 w-2/3 rounded-lg" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Squelette structurel complet (Navbar + Sidebar + Contenu) pendant la restauration de session.
 */
export function SkeletonAppLayout({ tone = "client" }: { tone?: "client" | "artisan" }) {
  return (
    <div role="status" aria-label="Préparation de votre espace ProxyJob" className="min-h-dvh bg-[var(--surface-canvas)]">
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200/75 lg:bg-white lg:p-4">
        <div className="mb-6 flex items-center gap-2.5 px-2 pt-1">
          <div className="pj-skeleton h-9 w-9 rounded-xl" />
          <div className="pj-skeleton h-5 w-24 rounded-lg" />
        </div>
        <div className="pj-skeleton mb-5 h-11 w-full rounded-2xl" />
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="pj-skeleton h-11 w-full rounded-2xl" />
          ))}
        </div>
      </aside>
      <div className="lg:pl-64">
        <div className="border-b border-slate-200/75 bg-white/90 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="pj-skeleton h-7 w-36 rounded-xl" />
            <div className="flex items-center gap-2">
              <div className="pj-skeleton h-11 w-11 rounded-2xl" />
              <div className="pj-skeleton h-11 w-11 rounded-full" />
            </div>
          </div>
        </div>
        <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:pb-12">
          <div className={`pj-skeleton mb-6 h-36 w-full rounded-3xl ${tone === "artisan" ? "opacity-90" : ""}`} />
          <SkeletonList count={4} />
        </main>
      </div>
      <div
        aria-hidden="true"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 px-4 py-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="pj-skeleton mx-auto h-9 w-12 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Empty({
  icon: Icon,
  title,
  text,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  tone?: "client" | "artisan" | "neutral";
}) {
  const iconWrap =
    tone === "artisan"
      ? "bg-artisan-100 text-artisan-700"
      : tone === "client"
      ? "bg-client-50 text-client-600"
      : "bg-slate-100 text-slate-500";
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-dashed border-slate-200 bg-white/80 px-6 py-12 text-center shadow-xs">
      <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${iconWrap}`}>
        <Icon size={26} aria-hidden="true" />
      </span>
      <p className="font-semibold text-slate-800">{title}</p>
      {text && <p className="max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center justify-between gap-2">
      <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">{children}</h2>
      {right}
    </div>
  );
}
