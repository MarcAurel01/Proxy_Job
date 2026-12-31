"use client";

import { useEffect, useRef, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { Lightbox } from "@/components/Lightbox";
import { PhotoPicker } from "@/components/PhotoPicker";
import { SETTINGS_INPUT_CLS, SettingsPageHeader } from "@/components/settings/SettingsPageHeader";
import { Avatar } from "@/components/ui";
import { api } from "@/lib/api-client";
import { triggerAccountEventNotif } from "@/lib/push-notifications";
import {
  clearStoredLocation,
  geocodeCity,
  getStoredLocationMeta,
  requestLocation,
  storeLocation,
  SUGGESTED_CITIES,
} from "@/lib/location";
import { CheckCircle2, LocateFixed, UserPen } from "lucide-react";

export default function ParametresProfilPage() {
  return (
    <AppShell space="client" allowAnySpace title="Profil & localisation">
      <ParametresProfilView />
    </AppShell>
  );
}

function ParametresProfilView() {
  const { me, refresh } = useSession();
  const [form, setForm] = useState<{
    name: string;
    city: string;
    bio: string;
    avatar: string;
  } | null>(() =>
    me
      ? {
          name: me.user.name,
          city: me.user.city ?? "",
          bio: me.user.bio ?? "",
          avatar: me.user.avatar ?? "",
        }
      : null
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoDirty, setPhotoDirty] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [avatarView, setAvatarView] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (me && !form) {
      setForm({
        name: me.user.name,
        city: me.user.city ?? "",
        bio: me.user.bio ?? "",
        avatar: me.user.avatar ?? "",
      });
    }
  }, [me, form]);

  if (!me || me.emailVerificationRequired || !form) return null;

  async function saveProfile() {
    if (busy || !form) return;
    setError("");
    setGpsStatus("");
    setGpsError("");
    if (!form.name.trim()) {
      setError("Veuillez saisir votre nom complet.");
      return;
    }
    setBusy(true);
    try {
      const nextCity = form.city.trim();
      const prevCity = (me?.user.city ?? "").trim();
      const meta = getStoredLocationMeta();
      const payload: Record<string, unknown> = {
        name: form.name,
        city: nextCity,
        bio: form.bio,
        avatar: form.avatar,
      };
      if (!nextCity) {
        payload.lat = null;
        payload.lng = null;
        clearStoredLocation(true);
      } else if (nextCity !== prevCity || meta.source !== "gps") {
        const resolved = await geocodeCity(nextCity);
        if (!resolved) {
          setError("Ville introuvable. Saisissez une ville valide ou utilisez le bouton « Ma position ».");
          return;
        }
        payload.city = resolved.city;
        payload.lat = resolved.lat;
        payload.lng = resolved.lng;
        setForm((prev) => (prev ? { ...prev, city: resolved.city } : prev));
        storeLocation(resolved.lat, resolved.lng, {
          source: "city",
          city: resolved.city,
          userId: me?.user.id,
        });
      }
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setPhotoDirty(false);
      setSaved(true);
      void triggerAccountEventNotif("profile_updated");
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaved(false), 3000);
      await refresh();
    } catch (e) {
      setError((e as Error).message || "Impossible d'enregistrer le profil.");
    } finally {
      setBusy(false);
    }
  }

  async function locateMe() {
    if (locating) return;
    setError("");
    setGpsStatus("");
    setGpsError("");
    setLocating(true);
    try {
      const coords = await requestLocation(me?.user.id);
      const res = await api<{ ok: boolean; city?: string }>("/api/geo", {
        method: "POST",
        body: JSON.stringify({
          lat: coords.lat,
          lng: coords.lng,
          city: coords.city || "",
          accuracy: coords.accuracy,
          source: "gps",
        }),
      });
      const resolvedCity = res.city || coords.city || "";
      if (resolvedCity) {
        storeLocation(coords.lat, coords.lng, {
          source: "gps",
          city: resolvedCity,
          userId: me?.user.id,
        });
        setForm((prev) => (prev ? { ...prev, city: resolvedCity } : prev));
        setGpsStatus(`Position GPS détectée : ${resolvedCity}`);
      } else {
        setGpsStatus("Position GPS mise à jour.");
      }
      await refresh();
    } catch (e) {
      setGpsError((e as Error).message || "Position GPS indisponible.");
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SettingsPageHeader
        title="Profil & localisation"
        subtitle="Modifiez votre photo, votre nom, votre présentation et votre ville."
        icon={UserPen}
      />

      <section className="soft-card space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-4">
          {form.avatar ? (
            <button
              type="button"
              aria-label="Agrandir ma photo de profil"
              onClick={() => setAvatarView(true)}
              className="shrink-0 transition-transform active:scale-95"
            >
              <Avatar name={form.name || me.user.name} src={form.avatar} size="xl" presenceUserId={me.user.id} />
            </button>
          ) : (
            <Avatar name={form.name || me.user.name} size="xl" presenceUserId={me.user.id} />
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Photo de profil</h2>
            <PhotoPicker
              value={form.avatar}
              onChange={(v) => {
                setForm({ ...form, avatar: v });
                setPhotoDirty(true);
                if (error) setError("");
              }}
              label="Choisir une photo"
              hidePreview
            />
            {photoDirty && (
              <p role="status" className="text-xs font-semibold text-client-700">
                Photo sélectionnée — cliquez sur « Enregistrer » ci-dessous pour appliquer.
              </p>
            )}
          </div>
        </div>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveProfile();
        }}
        className="soft-card space-y-4 p-5"
      >
        <h2 className="font-display text-sm font-bold text-slate-900">Informations personnelles</h2>

        <div>
          <label htmlFor="profil-name" className="mb-1.5 block text-sm font-semibold text-slate-700">
            Nom complet
          </label>
          <input
            id="profil-name"
            maxLength={100}
            className={SETTINGS_INPUT_CLS}
            value={form.name}
            onChange={(e) => {
              setForm({ ...form, name: e.target.value });
              if (error) setError("");
            }}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="profil-city" className="block text-sm font-semibold text-slate-700">
              Ville
            </label>
            <button
              type="button"
              onClick={() => void locateMe()}
              disabled={locating}
              className="pj-interactive inline-flex min-h-11 items-center gap-1 rounded-full bg-client-50 px-3 py-1.5 text-xs font-semibold text-client-700 ring-1 ring-client-200/80 hover:-translate-y-0.5 hover:bg-client-100 disabled:opacity-60"
            >
              <LocateFixed size={13} aria-hidden="true" className={locating ? "animate-spin" : ""} />
              {locating ? "GPS…" : "Ma position"}
            </button>
          </div>
          <input
            id="profil-city"
            maxLength={100}
            list="profil-cities-list"
            placeholder="Ex. Cotonou, Abidjan, Paris…"
            className={SETTINGS_INPUT_CLS}
            value={form.city}
            onChange={(e) => {
              setForm({ ...form, city: e.target.value });
              if (error) setError("");
            }}
          />
          <datalist id="profil-cities-list">
            {SUGGESTED_CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {gpsStatus && (
            <p role="status" className="mt-1.5 text-xs font-semibold text-emerald-700">
              {gpsStatus}
            </p>
          )}
          {gpsError && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-red-700">
              {gpsError}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="profil-bio" className="mb-1.5 block text-sm font-semibold text-slate-700">
            Bio
          </label>
          <textarea
            id="profil-bio"
            maxLength={500}
            className={SETTINGS_INPUT_CLS}
            rows={4}
            placeholder="Présentez-vous en quelques lignes…"
            value={form.bio}
            onChange={(e) => {
              setForm({ ...form, bio: e.target.value });
              if (error) setError("");
            }}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} aria-hidden="true" /> Profil enregistré
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="pj-btn min-h-12 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-semibold text-white shadow-md hover:bg-client-700 disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      {avatarView && form.avatar && (
        <Lightbox images={[{ src: form.avatar, alt: form.name || me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
