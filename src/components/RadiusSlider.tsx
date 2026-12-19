"use client";

import { useId } from "react";
import { Compass } from "lucide-react";

type RadiusSliderProps = {
  value: number;
  onChange: (km: number) => void;
  min?: number;
  max?: number;
  tone?: "client" | "artisan";
  label?: string;
};

/**
 * Curseur de distance libre (Clean & Soft UI) permettant de choisir exactement
 * le rayon de recherche souhaité en kilomètres.
 */
export function RadiusSlider({
  value,
  onChange,
  min = 1,
  max = 150,
  tone = "client",
  label = "Rayon de proximité",
}: RadiusSliderProps) {
  const id = useId();
  const clamped = Math.min(max, Math.max(min, value));
  const pct = Math.round(((clamped - min) / Math.max(1, max - min)) * 100);
  const fillColor = tone === "artisan" ? "#FBBF24" : "#1E40AF";
  const badgeCls =
    tone === "artisan"
      ? "bg-artisan-500 text-slate-950 ring-1 ring-artisan-400"
      : "bg-client-600 text-white shadow-xs";

  return (
    <div className="w-full space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
        >
          <Compass
            size={14}
            aria-hidden="true"
            className={tone === "artisan" ? "text-amber-600" : "text-client-600"}
          />
          {label}
        </label>
        <output
          htmlFor={id}
          className={`inline-flex min-w-16 items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${badgeCls}`}
        >
          {clamped} km
        </output>
      </div>

      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={clamped}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label} (${clamped} km)`}
        className={`pj-range w-full cursor-pointer ${tone === "artisan" ? "pj-range-artisan" : "pj-range-client"}`}
        style={{
          background: `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${pct}%, #e2e8f0 ${pct}%, #e2e8f0 100%)`,
        }}
      />

      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
        <span>{min} km</span>
        <span>{Math.round((min + max) / 2)} km</span>
        <span>{max} km</span>
      </div>
    </div>
  );
}
