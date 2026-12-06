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
import { validateEmail, validatePhone } from "@/lib/validation";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Home,
  KeyRound,
  LocateFixed,
  LockKeyhole,
  LogOut,
  Mail,
  Phone,
  Settings,
  ShieldCheck,
  UserPen,
  Users,
  Wrench,
} from "lucide-react";
import type { Space } from "@/lib/types";

type SettingsSection = "profile" | "phone" | "email" | "password" | null;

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

  // Panneau Paramètre & sous-sections dédiées
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<SettingsSection>("profile");

  // Modifications de profil
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoDirty, setPhotoDirty] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const [gpsError, setGpsError] = useState("");

  // Modification téléphone
  const [phoneInput, setPhoneInput] = useState(() => me?.user.phone ?? "");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [phoneSaved, setPhoneSaved] = useState("");

  // Modification email
  const [emailInput, setEmailInput] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailSuccess, setEmailSuccess] = useState("");

  // Mot de passe oublié
  const [resetEmail, setResetEmail] = useState(() => me?.user.email ?? "");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetSuccess, setResetSuccess] = useState("");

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
        city: me.user.city ?? "",
        bio: me.user.bio ?? "",
        avatar: me.user.avatar ?? "",
      });
      setPhoneInput(me.user.phone ?? "");
      setResetEmail(me.user.email ?? "");
    }
  }, [me, form, sessionLoading, router]);

  if ((sessionLoading && !me) || !me || !form) return <Spinner />;

  const hasClient = me.spaces.includes("client");
  const hasArtisan = me.spaces.includes("artisan");
  const fallbackHref = hasClient ? "/client" : "/artisan";

  function openSection(section: Exclude<SettingsSection, null>) {
    setSettingsOpen(true);
    setActiveSection((prev) => (prev === section ? null : section));
  }

  async function saveProfile() {
    setError("");
    setGpsStatus("");
    setGpsError("");
    if (!form?.name.trim()) {
      setError("Veuillez saisir votre nom complet.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        city: form.city,
        bio: form.bio,
        avatar: form.avatar,
      };
      if (form.city.trim()) {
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
      setPhotoDirty(false);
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

  async function savePhone() {
    setPhoneError("");
    setPhoneSaved("");
    const trimmed = phoneInput.trim();
    if (trimmed) {
      const check = validatePhone(trimmed);
      if (!check.ok) {
        setPhoneError(check.error);
        return;
      }
    } else if (!me?.user.email) {
      setPhoneError("Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte.");
      return;
    }
    setPhoneBusy(true);
    try {
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ phone: trimmed }),
      });
      setPhoneSaved(trimmed ? "Numéro de téléphone mis à jour." : "Numéro de téléphone retiré.");
      await refresh();
    } catch (e) {
      setPhoneError((e as Error).message || "Impossible de mettre à jour le téléphone.");
    } finally {
      setPhoneBusy(false);
    }
  }

  async function saveEmail() {
    setEmailError("");
    setEmailSuccess("");
    const check = validateEmail(emailInput);
    if (!check.ok) {
      setEmailError(check.error);
      return;
    }
    setEmailBusy(true);
    try {
      const res = await api<{ status: "verification_sent" | "updated"; email: string }>("/api/auth/email", {
        method: "POST",
        body: JSON.stringify({
          email: check.value,
          password: emailPassword,
        }),
      });
      setEmailPassword("");
      setEmailInput("");
      setEmailSuccess(
        res.status === "verification_sent"
          ? `Un lien de confirmation vient d'être envoyé à ${res.email}. Cliquez dessus pour finaliser le changement d'adresse.`
          : `Adresse email mise à jour : ${res.email}.`
      );
      await refresh();
    } catch (e) {
      setEmailError((e as Error).message || "Impossible de modifier l'adresse email.");
    } finally {
      setEmailBusy(false);
    }
  }

  async function sendResetPassword() {
    setResetError("");
    setResetSuccess("");
    const targetEmail = (resetEmail || me?.user.email || "").trim();
    const check = validateEmail(targetEmail);
    if (!check.ok) {
      setResetError("Saisissez une adresse email valide pour recevoir le lien de réinitialisation.");
      return;
    }
    setResetBusy(true);
    try {
      await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ contact: check.value }),
      });
      setResetSuccess(`Un email de réinitialisation de mot de passe a été envoyé à ${check.value}.`);
    } catch (e) {
      setResetError((e as Error).message || "Impossible d'envoyer le lien de réinitialisation.");
    } finally {
      setResetBusy(false);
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
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100 sm:text-sm";

  return (
    <div className="min-h-dvh bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref={fallbackHref} />
            <h1 className="text-lg font-extrabold text-slate-900">Mon compte</h1>
          </div>
          <Link href={fallbackHref} className="flex shrink-0 items-center gap-2">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={28} height={28} className="h-7 w-7 object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {/* Identité */}
        <section className="rounded-3xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-wrap items-center gap-4">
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
              <p className="truncate text-lg font-extrabold sm:text-xl">{me.user.name}</p>
              <p className="truncate text-sm text-client-100">
                {me.user.email || me.user.phone || "Coordonnées non renseignées"}
              </p>
              {me.user.city && (
                <p className="mt-0.5 truncate text-xs font-medium text-client-100/90">{me.user.city}</p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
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
        </section>

        {/* Espaces activés */}
        <section className="soft-card p-5">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Mes espaces activés</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div
              className={`flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 ${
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
              className={`flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 ${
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

          {hasClient && !hasArtisan && (
            <div className="mt-4 rounded-2xl border border-artisan-300 bg-artisan-50 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950">
                  <Wrench size={18} />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-extrabold text-slate-900">Devenir Jobeur</p>
                  <p className="text-xs text-slate-600">
                    Proposez vos services à proximité avec le même compte.
                  </p>
                </div>
              </div>
              <Link
                href="/devenir-artisan"
                className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-xs transition-transform active:scale-95"
              >
                Configurer mon profil Jobeur <ArrowRight size={15} />
              </Link>
            </div>
          )}

          {hasArtisan && !hasClient && (
            <div className="mt-4 rounded-2xl border border-client-200 bg-client-50 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white">
                  <Home size={18} />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-extrabold text-slate-900">Activer l&apos;espace Client</p>
                  <p className="text-xs text-slate-600">
                    Trouvez des jobeurs près de chez vous avec le même compte.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={activateClientSpace}
                disabled={activating === "client"}
                className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-transform active:scale-95 disabled:opacity-60"
              >
                <KeyRound size={15} /> {activating === "client" ? "Activation…" : "Activer mon espace Client"}
              </button>
            </div>
          )}

          {hasArtisan && (
            <Link
              href="/artisan/profil"
              className="mt-3.5 flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-extrabold text-slate-800 transition-transform active:scale-[0.98] hover:bg-slate-100"
            >
              <Wrench size={16} className="text-amber-700" /> Gérer mon profil professionnel
            </Link>
          )}
        </section>

        {/* Bouton Paramètre et panneau complet */}
        <section className="soft-card overflow-hidden">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-expanded={settingsOpen}
            className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50/80"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                <Settings size={19} aria-hidden="true" />
              </span>
              <div>
                <p className="text-base font-extrabold text-slate-900">Paramètre</p>
                <p className="text-xs text-slate-500">
                  Modifications de profil, téléphone, adresse email et mot de passe oublié
                </p>
              </div>
            </div>
            <ChevronDown
              size={20}
              aria-hidden="true"
              className={`shrink-0 text-slate-400 transition-transform duration-200 ${settingsOpen ? "rotate-180 text-client-600" : ""}`}
            />
          </button>

          {settingsOpen && (
            <div className="animate-pj-slide space-y-4 border-t border-slate-100 p-5 sm:p-6">
              {/* Raccourcis de sections dans Paramètre */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => openSection("profile")}
                  aria-expanded={activeSection === "profile"}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.99] ${
                    activeSection === "profile"
                      ? "border-client-500 bg-client-50 text-client-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <UserPen size={16} aria-hidden="true" />
                    Modifications de profil
                  </span>
                  <ChevronDown size={16} className={activeSection === "profile" ? "rotate-180" : ""} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("phone")}
                  aria-expanded={activeSection === "phone"}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.99] ${
                    activeSection === "phone"
                      ? "border-client-500 bg-client-50 text-client-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Phone size={16} aria-hidden="true" />
                    Modifier le numéro de téléphone
                  </span>
                  <ChevronDown size={16} className={activeSection === "phone" ? "rotate-180" : ""} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("email")}
                  aria-expanded={activeSection === "email"}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.99] ${
                    activeSection === "email"
                      ? "border-client-500 bg-client-50 text-client-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Mail size={16} aria-hidden="true" />
                    Modifier l&apos;email
                  </span>
                  <ChevronDown size={16} className={activeSection === "email" ? "rotate-180" : ""} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("password")}
                  aria-expanded={activeSection === "password"}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition-transform active:scale-[0.99] ${
                    activeSection === "password"
                      ? "border-client-500 bg-client-50 text-client-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <LockKeyhole size={16} aria-hidden="true" />
                    Mot de passe oublié
                  </span>
                  <ChevronDown size={16} className={activeSection === "password" ? "rotate-180" : ""} />
                </button>
              </div>

              {/* 1. Modifications de profil : Photo (bouton seul sans photo) + Informations personnelles */}
              {activeSection === "profile" && (
                <div className="animate-pj-fade space-y-5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
                  <div>
                    <h2 className="mb-2.5 text-sm font-extrabold text-slate-900">Photo de profil</h2>
                    <PhotoPicker
                      value={form.avatar}
                      onChange={(v) => {
                        setForm({ ...form, avatar: v });
                        setPhotoDirty(true);
                      }}
                      label="Choisir une photo"
                      hidePreview
                    />
                    {photoDirty && (
                      <p role="status" className="mt-2 text-xs font-semibold text-client-700">
                        Photo sélectionnée — cliquez sur « Enregistrer » ci-dessous pour appliquer.
                      </p>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveProfile();
                    }}
                    className="space-y-4 border-t border-slate-200/70 pt-4"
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

                    <div>
                      <label htmlFor="profil-bio" className="mb-1.5 block text-sm font-bold text-slate-700">
                        Bio
                      </label>
                      <textarea
                        id="profil-bio"
                        className={inputCls}
                        rows={3}
                        value={form.bio}
                        onChange={(e) => {
                          setForm({ ...form, bio: e.target.value });
                          if (error) setError("");
                        }}
                      />
                    </div>

                    {error && (
                      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                        {error}
                      </p>
                    )}
                    {saved && (
                      <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-700">
                        <CheckCircle2 size={16} /> Profil enregistré
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-12 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-bold text-white shadow-md transition-transform active:scale-[0.98] disabled:opacity-60"
                    >
                      {busy ? "Enregistrement…" : "Enregistrer"}
                    </button>
                  </form>
                </div>
              )}

              {/* 2. Modification de numéro de téléphone */}
              {activeSection === "phone" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    savePhone();
                  }}
                  className="animate-pj-fade space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5"
                >
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Modification de numéro de téléphone</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Numéro actuel : {me.user.phone || "Aucun numéro enregistré"}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="param-phone" className="mb-1.5 block text-sm font-bold text-slate-700">
                      Nouveau numéro {me.user.email ? "(facultatif)" : ""}
                    </label>
                    <input
                      id="param-phone"
                      type="tel"
                      placeholder="06 45 78 90 12"
                      className={inputCls}
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (phoneError) setPhoneError("");
                        if (phoneSaved) setPhoneSaved("");
                      }}
                    />
                  </div>
                  {phoneError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                      {phoneError}
                    </p>
                  )}
                  {phoneSaved && (
                    <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-700">
                      <CheckCircle2 size={16} /> {phoneSaved}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={phoneBusy}
                    className="min-h-11 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {phoneBusy ? "Enregistrement…" : "Mettre à jour le téléphone"}
                  </button>
                </form>
              )}

              {/* 3. Modification d'adresse email */}
              {activeSection === "email" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEmail();
                  }}
                  className="animate-pj-fade space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5"
                >
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Modification d&apos;adresse email</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Email actuel : {me.user.email || "Aucun email associé"}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="param-email" className="mb-1.5 block text-sm font-bold text-slate-700">
                      Nouvelle adresse email
                    </label>
                    <input
                      id="param-email"
                      type="email"
                      autoComplete="email"
                      placeholder="nouveau@exemple.fr"
                      className={inputCls}
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (emailError) setEmailError("");
                        if (emailSuccess) setEmailSuccess("");
                      }}
                    />
                  </div>
                  {me.user.email && (
                    <div>
                      <label htmlFor="param-email-pass" className="mb-1.5 block text-sm font-bold text-slate-700">
                        Mot de passe actuel (confirmation de sécurité)
                      </label>
                      <input
                        id="param-email-pass"
                        type="password"
                        autoComplete="current-password"
                        placeholder="Votre mot de passe actuel"
                        className={inputCls}
                        value={emailPassword}
                        onChange={(e) => {
                          setEmailPassword(e.target.value);
                          if (emailError) setEmailError("");
                        }}
                      />
                    </div>
                  )}
                  {emailError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                      {emailError}
                    </p>
                  )}
                  {emailSuccess && (
                    <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
                      {emailSuccess}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={emailBusy}
                    className="min-h-11 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {emailBusy ? "Envoi en cours…" : "Modifier l'adresse email"}
                  </button>
                </form>
              )}

              {/* 4. Mot de passe oublié */}
              {activeSection === "password" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendResetPassword();
                  }}
                  className="animate-pj-fade space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5"
                >
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Mot de passe oublié</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Recevez un lien sécurisé par email pour définir un nouveau mot de passe.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="param-reset-email" className="mb-1.5 block text-sm font-bold text-slate-700">
                      Adresse email de réinitialisation
                    </label>
                    <input
                      id="param-reset-email"
                      type="email"
                      autoComplete="email"
                      placeholder="nom@domaine.fr"
                      className={inputCls}
                      value={resetEmail}
                      onChange={(e) => {
                        setResetEmail(e.target.value);
                        if (resetError) setResetError("");
                        if (resetSuccess) setResetSuccess("");
                      }}
                    />
                  </div>
                  {resetError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                      {resetError}
                    </p>
                  )}
                  {resetSuccess && (
                    <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
                      {resetSuccess}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="min-h-11 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {resetBusy ? "Envoi du lien…" : "Envoyer le lien de réinitialisation"}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        {/* Tout en bas : Mise en garde & Déconnexion */}
        <section className="space-y-3 pt-2">
          <Link
            href="/securite"
            className="flex items-center gap-3 rounded-3xl border border-emerald-200/80 bg-emerald-50/80 p-4 shadow-xs transition-transform active:scale-[0.99]"
          >
            <ShieldCheck size={20} className="shrink-0 text-emerald-600" />
            <div className="flex-1">
              <p className="text-sm font-extrabold text-emerald-900">Mise en garde & conseils de sécurité</p>
              <p className="text-xs text-emerald-700">Lire les recommandations ProxyJob avant toute prestation</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-emerald-700" aria-hidden="true" />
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
        </section>
      </main>

      {avatarView && form.avatar && (
        <Lightbox images={[{ src: form.avatar, alt: me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
