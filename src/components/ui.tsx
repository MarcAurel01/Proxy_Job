"use client";

import { useEffect, useState, type ReactNode } from "react";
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
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  tone?: "client" | "artisan";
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
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name}
        width={pxSizes[size]}
        height={pxSizes[size]}
        loading="lazy"
        onError={() => setBroken(true)}
        className={`${sizes[size]} shrink-0 rounded-full object-cover ring-2 ring-white shadow-xs ${className}`}
      />
    );
  }
  const grad =
    tone === "artisan"
      ? "bg-gradient-to-br from-artisan-400 to-artisan-600 text-slate-950"
      : "bg-gradient-to-br from-client-600 to-client-500 text-white";
  return (
    <div
      className={`${sizes[size]} flex shrink-0 items-center justify-center rounded-full ${grad} font-extrabold shadow-xs ${className}`}
    >
      {initials(name)}
    </div>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Note ${value.toFixed(1)} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          className={
            i <= Math.round(value)
              ? "fill-artisan-500 text-artisan-500"
              : "fill-slate-200 text-slate-200"
          }
        />
      ))}
    </span>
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
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
      <div aria-hidden="true" className={`h-9 w-9 animate-spin rounded-full border-[3px] border-slate-200 ${ringTone}`} />
      <p className="text-sm font-medium">{label}</p>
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
        <div key={i} className="soft-card animate-pulse p-5">
          <div className="flex items-start gap-3.5">
            <div className="h-14 w-14 shrink-0 rounded-full bg-slate-200" />
            <div className="flex-1 space-y-2.5 py-1">
              <div className="h-4 w-1/2 rounded-lg bg-slate-200" />
              <div className="h-3 w-1/3 rounded-lg bg-slate-100" />
              <div className="h-3 w-2/3 rounded-lg bg-slate-100" />
            </div>
          </div>
        </div>
      ))}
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
      <p className="font-bold text-slate-800">{title}</p>
      {text && <p className="max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center justify-between gap-2">
      <h2 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">{children}</h2>
      {right}
    </div>
  );
}
