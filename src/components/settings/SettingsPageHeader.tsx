"use client";

import type { LucideIcon } from "lucide-react";
import { BackButton } from "@/components/BackButton";

export const SETTINGS_INPUT_CLS =
  "w-full rounded-2xl border border-slate-200/80 bg-slate-50/75 px-4 py-3 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:bg-white focus:ring-4 focus:ring-client-100/70 sm:text-sm";

export function SettingsPageHeader({
  title,
  subtitle,
  icon: Icon,
  backHref = "/parametres",
  backLabel = "Paramètres",
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="space-y-3">
      <BackButton fallbackHref={backHref} label={backLabel} />
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600 ring-1 ring-client-100/80">
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
