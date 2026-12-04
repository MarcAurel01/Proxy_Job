"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { api } from "@/lib/api-client";
import {
  geocodeCity,
  getStoredLocationMeta,
  LOCATION_EVENT,
  requestLocation,
  storeLocation,
  SUGGESTED_CITIES,
  type LocationSource,
  type StoredLocation,
} from "@/lib/location";
import { Check, LocateFixed, MapPin, Pencil, X } from "lucide-react";

type LocationBarProps = {
  tone?: "client" | "artisan";
  onChange?: (loc: StoredLocation) => void;
  compact?: boolean;
};

export function LocationBar({ tone = "client", onChange, compact = false }: LocationBarProps) {
  const datalistId = useId();
  const [meta, setMeta] = useState<{
    lat: number;
    lng: number;
    source: LocationSource;
    city: string;
  }>({
    lat: 48.8566,
    lng: 2.3522,
    source: "default",
    city: "Paris",
  });
  const [locating, setLocating] = useState(false);
  const [editingCity, setEditingCity] = useState(false);
  const [cityInput, setCityInput] = useState("");
  const [cityBusy, setCityBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const syncMeta = useCallback(() => {
    setMeta(getStoredLocationMeta());
  }, []);

  useEffect(() => {
    syncMeta();
    window.addEventListener(LOCATION_EVENT, syncMeta);
    return () => window.removeEventListener(LOCATION_EVENT, syncMeta);
  }, [syncMeta]);

  const accentIcon = tone === "artisan" ? "text-amber-600" : "text-client-600";
  const gpsBtnCls =
    tone === "artisan"
      ? "bg-artisan-100 text-amber-900 ring-1 ring-artisan-300/80 hover:bg-artisan-200/70"
      : "bg-client-50 text-client-700 ring-1 ring-client-200/80 hover:bg-client-100/70";
  const submitBtnCls =
    tone === "artisan"
      ? "bg-artisan-500 text-slate-950"
      : "bg-client-600 text-white";

  async function handleUseGps() {
    setStatusMsg("");
    setLocating(true);
    try {
      const p = await requestLocation();
      syncMeta();
      await api("/api/geo", { method: "POST", body: JSON.stringify(p) }).catch(() => {});
      onChange?.(p);
    } catch {
      setStatusMsg(
        "Position GPS indisponible ou refusée. Vous pouvez saisir votre ville ci-contre."
      );
      setEditingCity(true);
    } finally {
      setLocating(false);
    }
  }

  async function handleSaveCity(e: React.FormEvent) {
    e.preventDefault();
    const raw = cityInput.trim();
    if (!raw) return;
    setStatusMsg("");
    setCityBusy(true);
    try {
      const found = await geocodeCity(raw);
      if (!found) {
        setStatusMsg("Ville introuvable. Vérifiez l'orthographe (ex. Lyon, Marseille, Bordeaux).");
        return;
      }
      storeLocation(found.lat, found.lng, { source: "city", city: found.city });
      syncMeta();
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ city: found.city, lat: found.lat, lng: found.lng }),
      }).catch(() => {});
      setEditingCity(false);
      setCityInput("");
      onChange?.({ lat: found.lat, lng: found.lng });
    } finally {
      setCityBusy(false);
    }
  }

  const label =
    meta.source === "gps"
      ? meta.city
        ? `Ma position GPS (${meta.city})`
        : "Position : ma localisation GPS"
      : meta.source === "city"
        ? `Ville : ${meta.city}`
        : "Position par défaut : Paris";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <MapPin size={14} className={accentIcon} />
          {label}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {!compact && (
            <button
              type="button"
              onClick={() => {
                setCityInput(meta.city || "");
                setEditingCity((v) => !v);
                setStatusMsg("");
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-transform hover:bg-slate-50 active:scale-95"
            >
              <Pencil size={12} /> Changer de ville
            </button>
          )}
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-2xl px-3.5 py-1.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60 ${gpsBtnCls}`}
          >
            <LocateFixed size={14} className={locating ? "animate-spin" : ""} />
            {locating ? "Localisation…" : "Ma position"}
          </button>
        </div>
      </div>

      {editingCity && (
        <form onSubmit={handleSaveCity} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-2">
          <input
            type="text"
            list={datalistId}
            aria-label="Saisir votre ville"
            placeholder="Ex. Lyon, Marseille, Toulouse…"
            value={cityInput}
            onChange={(e) => setCityInput(e.target.value)}
            className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-client-500"
          />
          <datalist id={datalistId}>
            {SUGGESTED_CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button
            type="submit"
            disabled={cityBusy || !cityInput.trim()}
            className={`inline-flex min-h-10 items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-bold shadow-xs transition-transform active:scale-95 disabled:opacity-50 ${submitBtnCls}`}
          >
            <Check size={14} /> {cityBusy ? "…" : "Valider"}
          </button>
          <button
            type="button"
            aria-label="Fermer"
            onClick={() => setEditingCity(false)}
            className="flex min-h-10 min-w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70"
          >
            <X size={14} />
          </button>
        </form>
      )}

      {statusMsg && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          {statusMsg}
        </p>
      )}
    </div>
  );
}
