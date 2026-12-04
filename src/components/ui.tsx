"use client";

import { Star } from "lucide-react";
import type { ReactNode } from "react";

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
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizes = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-14 w-14 text-lg",
    xl: "h-20 w-20 text-2xl",
  };
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        loading="lazy"
        className={`${sizes[size]} shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  return (
    <div
      className={`${sizes[size]} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-client-600 to-client-400 font-bold text-white ${className}`}
    >
      {initials(name)}
    </div>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          className={
            i <= Math.round(value)
              ? "fill-artisan-500 text-artisan-500"
              : "fill-gray-200 text-gray-200"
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
    gray: "bg-gray-100 text-gray-700",
    blue: "bg-client-50 text-client-700",
    yellow: "bg-artisan-100 text-artisan-600",
    green: "bg-green-100 text-green-700",
    red: "bg-red-100 text-red-700",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ label = "Chargement…" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-16 text-gray-400">
      <div className="h-8 w-8 animate-spin rounded-full border-3 border-gray-200 border-t-client-600" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

/**
 * Squelette de chargement pour listes de cartes (évite les sauts de mise en page).
 */
export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="Chargement en cours" className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="h-14 w-14 shrink-0 rounded-full bg-gray-200" />
            <div className="flex-1 space-y-2 py-1">
              <div className="h-4 w-1/2 rounded bg-gray-200" />
              <div className="h-3 w-1/3 rounded bg-gray-100" />
              <div className="h-3 w-2/3 rounded bg-gray-100" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon, title, text }: { icon: string; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200 bg-white px-6 py-12 text-center">
      <div className="text-4xl">{icon}</div>
      <p className="font-semibold text-gray-700">{title}</p>
      {text && <p className="text-sm text-gray-400">{text}</p>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-base font-bold text-gray-900">{children}</h2>
      {right}
    </div>
  );
}
