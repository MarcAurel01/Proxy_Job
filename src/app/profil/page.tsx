"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { PresenceBadge } from "@/components/PresenceBadge";
import { Avatar, Badge, Spinner } from "@/components/ui";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import {
  geocodeCity,
  requestLocation,
  storeLocation,
  SUGGESTED_CITIES,
} from "@/lib/location";
import { validatePhone } from "@/lib/validation";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Home,
  KeyRound,
  LocateFixed,
  LogOut,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import type { Space } from "@/lib/types";

export default function ProfilPage() {
  return (
    <SessionProvider>
      <ProfilView />
    </SessionProvider>
  );
}

function ProfilView() {
  const router = useRouter();
  const { me, loading: sessionLoading, loggingOut, refresh, logout } = useSession();
  const [form, setForm] = useState<{ name: string; phone: string; city: string; bio: string; avatar: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const [gpsError, setGpsError] = useState("");
  const [activating, setActivating] = useState<Space | null>(null);
  const [avatarView, setAvatarView] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!sessionLoading && !me) {
      router.replace("/auth");
      return;
    }
    if (me && !form) {
      setForm({
        name: me.user.name,
        phone: me.user.phone,
        city: me.user.city ?? "",
        bio: me.user.bio ?? "",
        avatar: me.user.avatar ?? "",
      });
    }
  }, [me, form, sessionLoading, router]);

  if (sessionLoading || !me || !form) return <Spinner />;

  const hasClient = me.spaces.includes("client");
  const hasArtisan = me.spaces.includes("artisan");
  const fallbackHref = hasClient ? "/client" : "/artisan";

  async function save() {
    setError("");
    setGpsStatus("");
    setGpsError("");
    if (form?.phone?.trim()) {
      const phoneCheck = validatePhone(form.phone);
      if (!phoneCheck.ok) {
        setError(phoneCheck.error);
        return;
      }
    } else if (!me?.user.email) {
      setError("Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (form?.city?.trim()) {
        const resolved = await geocodeCity(form.city.trim());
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
      setSaved(true);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaved(false), 2500);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function locateMe() {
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
        setGpsStatus("Position GPS mise à jour !");
      }
      await refresh();
    } catch (e) {
      setGpsError((e as Error).message || "Position GPS indisponible.");
    } finally {
      setLocating(false);
    }
  }

  async function activateClientSpace() {
    setError("");
    setActivating("client");
    try {
      await api("/api/spaces", { method: "POST", body: JSON.stringify({ space: "client" }) });
      await refresh();
      window.location.href = "/client";
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActivating(null);
    }
  }

  const inputCls =
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100";

  return (
    <div className="min-h-dvh bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref={fallbackHref} />
            <h1 className="text-lg font-extrabold text-slate-900">Mon compte</h1>
          </div>
          <Link href={fallbackHref} className="hidden items-center gap-2 sm:flex">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={28} height={28} className="h-7 w-7 object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto grid max-w-5xl grid-cols-1 items-start gap-5 px-4 py-6 pb-16 sm:px-6 lg:grid-cols-12">
        {/* Colonne gauche : Identité & Espaces */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white shadow-lg sm:p-6">
            <div className="flex items-center gap-4">
              {form.avatar ? (
                <button
                  type="button"
                  aria-label="Agrandir ma photo de profil"
                  onClick={() => setAvatarView(true)}
                  className="shrink-0 transition-transform active:scale-95"
                >
                  <Avatar name={me.user.name} src={form.avatar} size="xl" />
                </button>
              ) : (
                <Avatar name={me.user.name} size="xl" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-extrabold">{me.user.name}</p>
                <p className="truncate text-sm text-client-100">{me.user.email || me.user.phone}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <PresenceBadge userId={me.user.id} inverted />
                  {me.user.emailVerified && (
                    <Badge tone="yellow">
                      <CheckCircle2 size={12} /> Email vérifié
                    </Badge>
                  )}
                  {me.user.phoneVerified && (
                    <Badge tone="yellow">
                      <CheckCircle2 size={12} /> Téléphone vérifié
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Espaces activés */}
          <section className="soft-card p-5">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">Mes espaces activés</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={`flex items-center gap-2.5 rounded-2xl border-2 px-3 py-3 ${
                  hasClient ? "border-client-500 bg-client-50/70" : "border-slate-100 bg-slate-50 opacity-60"
                }`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${hasClient ? "bg-client-600 text-white" : "bg-slate-200 text-slate-500"}`}>
                  <Home size={17} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900">Client</p>
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    {hasClient ? (
                      <>
                        <CheckCircle2 size={11} className="text-client-600" /> Activé
                      </>
                    ) : (
                      "Non activé"
                    )}
                  </p>
                </div>
              </div>
              <div
                className={`flex items-center gap-2.5 rounded-2xl border-2 px-3 py-3 ${
                  hasArtisan ? "border-artisan-500 bg-artisan-50" : "border-slate-100 bg-slate-50 opacity-60"
                }`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${hasArtisan ? "bg-artisan-500 text-slate-950" : "bg-slate-200 text-slate-500"}`}>
                  <Wrench size={17} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900">Jobeur</p>
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    {hasArtisan ? (
                      <>
                        <CheckCircle2 size={11} className="text-amber-700" /> Activé
                      </>
                    ) : (
                      "Non activé"
                    )}
                  </p>
                </div>
              </div>
            </div>
            {hasClient && hasArtisan && (
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
                <Users size={14} className="mt-0.5 shrink-0 text-client-600" />
                <span>
                  Vos deux espaces sont actifs : utilisez le bouton <ArrowLeftRight size={12} className="inline" /> dans
                  l&apos;en-tête pour basculer sans reconnexion.
                </span>
              </p>
            )}
          </section>

          {hasClient && !hasArtisan && (
            <section className="rounded-3xl border border-artisan-300 bg-artisan-50 p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-artisan-500 text-slate-950">
                  <Wrench size={20} />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-extrabold text-slate-900">Devenir Jobeur</p>
                  <p className="text-xs text-slate-600">
                    Proposez vos services à proximité — même compte, aucun nouveau mot de passe.
                  </p>
                </div>
              </div>
              <Link
                href="/devenir-artisan"
                className="mt-3.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-xs transition-transform active:scale-95"
              >
                Configurer mon profil Jobeur <ArrowRight size={15} />
              </Link>
            </section>
          )}

          {hasArtisan && !hasClient && (
            <section className="rounded-3xl border border-client-200 bg-client-50 p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white">
                  <Home size={20} />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-extrabold text-slate-900">Activer l&apos;espace Client</p>
                  <p className="text-xs text-slate-600">
                    Trouvez des jobeurs près de chez vous — même compte, aucun nouveau mot de passe.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={activateClientSpace}
                disabled={activating === "client"}
                className="mt-3.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-4 py-3 text-sm font-bold text-white shadow-xs transition-transform active:scale-95 disabled:opacity-60"
              >
                <KeyRound size={15} /> {activating === "client" ? "Activation…" : "Activer mon espace Client"}
              </button>
            </section>
          )}

          {hasArtisan && (
            <Link
              href="/artisan/profil"
              className="soft-card flex min-h-12 items-center justify-center gap-2 px-4 py-3 text-sm font-extrabold text-slate-800 transition-transform active:scale-[0.98]"
            >
              <Wrench size={16} className="text-amber-700" /> Gérer mon profil professionnel
            </Link>
          )}

          <Link href="/securite" className="flex items-center gap-3 rounded-3xl border border-emerald-200/80 bg-emerald-50/80 p-4 shadow-xs">
            <ShieldCheck size={20} className="shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-extrabold text-emerald-900">Mise en garde & conseils de sécurité</p>
              <p className="text-xs text-emerald-700">Lire les recommandations ProxyJob</p>
            </div>
          </Link>

          <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50 px-4 py-3.5 text-sm font-bold text-red-600 transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <LogOut size={16} className={loggingOut ? "animate-pulse" : ""} />
            {loggingOut ? "Déconnexion…" : "Se déconnecter"}
          </button>
        </div>

        {/* Colonne droite : Photo & Coordonnées */}
        <div className="space-y-4 lg:col-span-7">
          <section className="soft-card p-5">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">Photo de profil</h2>
            <PhotoPicker value={form.avatar} onChange={(v) => setForm({ ...form, avatar: v })} label="Choisir une photo" />
          </section>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="soft-card space-y-4 p-5 sm:p-6"
          >
            <h2 className="text-sm font-extrabold text-slate-900">Informations personnelles</h2>
            <div>
              <label htmlFor="profil-name" className="mb-1.5 block text-sm font-bold text-slate-700">
                Nom complet
              </label>
              <input
                id="profil-name"
                className={inputCls}
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  if (error) setError("");
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="profil-phone" className="mb-1.5 block text-sm font-bold text-slate-700">
                  Téléphone {me.user.email ? "(facultatif)" : ""}
                </label>
                <input
                  id="profil-phone"
                  type="tel"
                  placeholder="06 45 78 90 12"
                  className={inputCls}
                  value={form.phone}
                  onChange={(e) => {
                    setForm({ ...form, phone: e.target.value });
                    if (error) setError("");
                  }}
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="profil-city" className="block text-sm font-bold text-slate-700">
                    Ville
                  </label>
                  <button
                    type="button"
                    onClick={locateMe}
                    disabled={locating}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full bg-client-50 px-3 py-1.5 text-xs font-bold text-client-700 ring-1 ring-client-200/80 transition-transform active:scale-95 disabled:opacity-60"
                  >
                    <LocateFixed size={13} aria-hidden="true" className={locating ? "animate-spin" : ""} />
                    {locating ? "GPS…" : "Ma position"}
                  </button>
                </div>
                <input
                  id="profil-city"
                  list="profil-cities-list"
                  placeholder="Ex. Lyon, Marseille, Abidjan…"
                  className={inputCls}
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
                  <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
                    {gpsError}
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="profil-bio" className="mb-1.5 block text-sm font-bold text-slate-700">
                Bio
              </label>
              <textarea
                id="profil-bio"
                className={inputCls}
                rows={4}
                value={form.bio}
                onChange={(e) => {
                  setForm({ ...form, bio: e.target.value });
                  if (error) setError("");
                }}
              />
            </div>
            {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">{error}</p>}
            {saved && (
              <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-700">
                <CheckCircle2 size={16} /> Profil enregistré
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-2xl bg-client-600 px-5 py-3.5 text-sm font-bold text-white shadow-md transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? "Enregistrement…" : "Enregistrer"}
            </button>
          </form>
        </div>
      </main>

      {avatarView && form.avatar && (
        <Lightbox images={[{ src: form.avatar, alt: me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
