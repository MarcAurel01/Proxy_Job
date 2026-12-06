"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useSession } from "@/components/AppShell";
import { api } from "@/lib/api-client";
import {
  clearStoredLocation,
  geocodeCity,
  getStoredLocationMeta,
  LOCATION_EVENT,
  requestLocation,
  storeLocation,
  SUGGESTED_CITIES,
  type LocationSource,
  type StoredLocation,
} from "@/lib/location";
import { Check, LocateFixed, MapPin, Pencil, ShieldAlert, X } from "lucide-react";

type LocationBarProps = {
  tone?: "client" | "artisan";
  onChange?: (loc: StoredLocation | null) => void;
  compact?: boolean;
};

export function LocationBar({ tone = "client", onChange, compact = false }: LocationBarProps) {
  const { me, refresh } = useSession();
  const userId = me?.user?.id;
  const datalistId = useId();
  const [meta, setMeta] = useState<{
    lat: number | null;
    lng: number | null;
    source: LocationSource;
    city: string;
  }>({
    lat: null,
    lng: null,
    source: "unset",
    city: "",
  });
  const [locating, setLocating] = useState(false);
  const [editingCity, setEditingCity] = useState(false);
  const [cityInput, setCityInput] = useState("");
  const [cityBusy, setCityBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [isWarning, setIsWarning] = useState(false);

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
    tone === "artisan" ? "bg-artisan-500 text-slate-950" : "bg-client-600 text-white";

  async function handleUseGps() {
    setStatusMsg("");
    setIsWarning(false);
    setLocating(true);
    try {
      const p = await requestLocation(userId);
      const geoRes = await api<{ ok: boolean; city?: string; lat: number; lng: number }>(
        "/api/geo",
        {
          method: "POST",
          body: JSON.stringify({
            lat: p.lat,
            lng: p.lng,
            city: p.city || "",
            accuracy: p.accuracy,
            source: "gps",
          }),
        }
      );
      const resolvedCity = geoRes.city || p.city || "";
      storeLocation(p.lat, p.lng, { source: "gps", city: resolvedCity, userId });
      syncMeta();
      setIsWarning(false);
      setStatusMsg(
        resolvedCity
          ? `Localisation détectée : ${resolvedCity}`
          : "Position GPS vérifiée."
      );
      setEditingCity(false);
      void refresh();
      onChange?.({ lat: p.lat, lng: p.lng, city: resolvedCity });
    } catch (e) {
      const msg =
        (e as Error).message ||
        "Position GPS refusée ou bloquée (VPN/navigateur). Choisissez votre ville manuellement.";
      if (msg.includes("brutal") || msg.includes("VPN") || msg.includes("artificiel")) {
        clearStoredLocation(true);
        syncMeta();
        onChange?.(null);
      }
      setIsWarning(true);
      setStatusMsg(msg);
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
    setIsWarning(false);
    setCityBusy(true);
    try {
      const found = await geocodeCity(raw);
      if (!found) {
        setIsWarning(true);
        setStatusMsg(
          "Ville introuvable. Vérifiez l'orthographe (ex. Lyon, Marseille, Abidjan…)."
        );
        return;
      }
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ city: found.city, lat: found.lat, lng: found.lng }),
      });
      storeLocation(found.lat, found.lng, { source: "city", city: found.city, userId });
      syncMeta();
      setEditingCity(false);
      setCityInput("");
      void refresh();
      onChange?.({ lat: found.lat, lng: found.lng, city: found.city });
    } catch (ex) {
      setIsWarning(true);
      setStatusMsg(
        (ex as Error).message || "Impossible d'enregistrer votre ville. Réessayez."
      );
    } finally {
      setCityBusy(false);
    }
  }

  const label =
    meta.source === "gps"
      ? meta.city
        ? `Position GPS : ${meta.city}`
        : "Position GPS vérifiée"
      : meta.source === "city" && meta.city
        ? `Ville : ${meta.city}`
        : meta.source === "city"
          ? "Zone géographique enregistrée"
          : "Localisation non définie — activez le GPS ou choisissez votre ville";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
            meta.source === "unset" ? "text-amber-800" : "text-slate-700"
          }`}
        >
          <MapPin
            size={14}
            aria-hidden="true"
            className={meta.source === "unset" ? "text-amber-600" : accentIcon}
          />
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
                setIsWarning(false);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-transform hover:bg-slate-50 active:scale-95"
            >
              <Pencil size={12} aria-hidden="true" />
              {meta.city ? "Changer de ville" : "Choisir ma ville"}
            </button>
          )}
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-2xl px-3.5 py-1.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60 ${gpsBtnCls}`}
          >
            <LocateFixed size={14} aria-hidden="true" className={locating ? "animate-spin" : ""} />
            {locating ? "Localisation…" : "Ma position"}
          </button>
        </div>
      </div>

      {editingCity && (
        <form
          onSubmit={handleSaveCity}
          className="animate-pj-fade flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-2"
        >
          <input
            type="text"
            list={datalistId}
            aria-label="Saisir votre ville"
            placeholder="Ex. Lyon, Marseille, Abidjan…"
            value={cityInput}
            onChange={(e) => setCityInput(e.target.value)}
            className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-base font-medium text-slate-900 outline-none focus:border-client-500 sm:text-xs"
          />
          <datalist id={datalistId}>
            {SUGGESTED_CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button
            type="submit"
            disabled={cityBusy || !cityInput.trim()}
            className={`inline-flex min-h-11 items-center gap-1 rounded-xl px-4 py-1.5 text-xs font-bold shadow-xs transition-transform active:scale-95 disabled:opacity-50 ${submitBtnCls}`}
          >
            <Check size={14} aria-hidden="true" /> {cityBusy ? "…" : "Valider"}
          </button>
          <button
            type="button"
            aria-label="Fermer"
            onClick={() => setEditingCity(false)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </form>
      )}

      {statusMsg && (
        <p
          role={isWarning ? "alert" : "status"}
          className={`animate-pj-fade flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
            isWarning
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <ShieldAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{statusMsg}</span>
        </p>
      )}
    </div>
  );
}
