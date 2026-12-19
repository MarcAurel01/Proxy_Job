"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Badge } from "@/components/ui";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import {
  clearStoredLocation,
  geocodeCity,
  getStoredLocationMeta,
  requestLocation,
  storeLocation,
  SUGGESTED_CITIES,
} from "@/lib/location";
import { validateEmail, validatePhone } from "@/lib/validation";
import {
  CURRENCY_OPTIONS,
  currencySymbol,
  normalizeCurrency,
  setStoredCurrency,
  type CurrencyCode,
} from "@/lib/currency";
import { useCurrency } from "@/lib/use-currency";
import {
  startPhoneVerificationFirebase,
  confirmPhoneVerificationFirebase,
} from "@/lib/firebase-service";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Coins,
  HelpCircle,
  Home,
  KeyRound,
  LocateFixed,
  LockKeyhole,
  LogOut,
  Mail,
  MessageSquareCode,
  Phone,
  Settings,
  ShieldCheck,
  UserPen,
  Users,
  Wrench,
} from "lucide-react";
import type { Space } from "@/lib/types";

type SettingsSection = "profile" | "currency" | "phone" | "email" | "password" | null;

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
  const activeCurrency = useCurrency();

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

  // Devise d'affichage
  const [currencyBusy, setCurrencyBusy] = useState(false);
  const [currencyError, setCurrencyError] = useState("");
  const [currencySaved, setCurrencySaved] = useState("");

  // Modification téléphone + vérification SMS OTP
  const [phoneInput, setPhoneInput] = useState(() => me?.user.phone ?? "");
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState("");
  const [phoneSaved, setPhoneSaved] = useState("");
  const [phoneOtpStep, setPhoneOtpStep] = useState<{ e164: string; verificationId: string } | null>(null);
  const [phoneOtpCode, setPhoneOtpCode] = useState("");
  const [phoneOtpBusy, setPhoneOtpBusy] = useState(false);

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
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [avatarView, setAvatarView] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!sessionLoading && (!me || me.emailVerificationRequired)) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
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

  if (sessionLoading && !me) {
    return (
      <div role="status" aria-label="Chargement du compte" className="min-h-dvh bg-[var(--surface-canvas)]">
        <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="pj-skeleton h-9 w-36 rounded-2xl" />
            <div className="pj-skeleton h-8 w-8 rounded-xl" />
          </div>
        </header>
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
          <div className="pj-skeleton h-40 rounded-3xl" />
          <div className="pj-skeleton h-32 rounded-3xl" />
          <div className="pj-skeleton h-20 rounded-3xl" />
        </div>
      </div>
    );
  }
  if (!me || me.emailVerificationRequired || !form) return null;

  const hasClient = me.spaces.includes("client");
  const hasArtisan = me.spaces.includes("artisan");
  const fallbackHref = hasClient ? "/client" : "/artisan";

  function openSection(section: Exclude<SettingsSection, null>) {
    setSettingsOpen(true);
    setActiveSection((prev) => (prev === section ? null : section));
  }

  async function saveProfile() {
    if (busy) return;
    setError("");
    setGpsStatus("");
    setGpsError("");
    if (!form?.name.trim()) {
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
        setGpsStatus("Position GPS mise à jour !");
      }
      await refresh();
    } catch (e) {
      setGpsError((e as Error).message || "Position GPS indisponible.");
    } finally {
      setLocating(false);
    }
  }

  async function selectCurrency(next: CurrencyCode) {
    if (currencyBusy) return;
    const normalized = normalizeCurrency(next);
    setCurrencyError("");
    setCurrencySaved("");
    setCurrencyBusy(true);
    setStoredCurrency(normalized);
    try {
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ currency: normalized }),
      });
      await refresh();
      const chosen = CURRENCY_OPTIONS.find((c) => c.code === normalized)?.label ?? normalized;
      setCurrencySaved(`Devise enregistrée : ${chosen}.`);
    } catch (e) {
      setCurrencyError((e as Error).message || "Impossible d'enregistrer la devise.");
    } finally {
      setCurrencyBusy(false);
    }
  }

  async function savePhone() {
    if (phoneBusy) return;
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
      setPhoneOtpStep(null);
      setPhoneOtpCode("");
      await refresh();
    } catch (e) {
      setPhoneError((e as Error).message || "Impossible de mettre à jour le téléphone.");
    } finally {
      setPhoneBusy(false);
    }
  }

  async function sendPhoneOtp() {
    if (phoneOtpBusy || phoneBusy) return;
    setPhoneError("");
    setPhoneSaved("");
    const target = (phoneInput || me?.user.phone || "").trim();
    if (!target) {
      setPhoneError("Saisissez d'abord un numéro au format international (ex. +229 01 97 00 00 00).");
      return;
    }
    setPhoneOtpBusy(true);
    try {
      const res = await startPhoneVerificationFirebase(target, "profil-phone-recaptcha");
      setPhoneOtpStep(res);
      setPhoneOtpCode("");
      setPhoneSaved(`Code SMS envoyé à ${res.e164}. Saisissez les 6 chiffres ci-dessous.`);
    } catch (e) {
      setPhoneError((e as Error).message || "Impossible d'envoyer le code SMS.");
    } finally {
      setPhoneOtpBusy(false);
    }
  }

  async function confirmPhoneOtp() {
    if (!phoneOtpStep || phoneOtpBusy || phoneBusy) return;
    setPhoneError("");
    setPhoneSaved("");
    setPhoneOtpBusy(true);
    try {
      const res = await confirmPhoneVerificationFirebase(
        phoneOtpStep.verificationId,
        phoneOtpCode,
        phoneOtpStep.e164
      );
      setPhoneInput(res.phone);
      setPhoneOtpStep(null);
      setPhoneOtpCode("");
      setPhoneSaved(`Numéro ${res.phone} vérifié par SMS avec succès !`);
      await refresh();
    } catch (e) {
      setPhoneError((e as Error).message || "Impossible de confirmer le code SMS.");
    } finally {
      setPhoneOtpBusy(false);
    }
  }

  async function saveEmail() {
    if (emailBusy) return;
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
    if (resetBusy) return;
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
    if (activating) return;
    setError("");
    setActivating("client");
    try {
      await api("/api/spaces", { method: "POST", body: JSON.stringify({ space: "client" }) });
      await refresh();
      router.push("/client");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActivating(null);
    }
  }

  const inputCls =
    "w-full rounded-2xl border border-slate-200/80 bg-slate-50/75 px-4 py-3 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:bg-white focus:ring-4 focus:ring-client-100/70 sm:text-sm";

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref={fallbackHref} />
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-900">Mon compte</h1>
          </div>
          <Link href={fallbackHref} className="pj-interactive flex shrink-0 items-center gap-2 rounded-xl p-1">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={28} height={28} className="h-7 w-7 object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {/* Identité */}
        <section className="rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-5 text-white shadow-[var(--shadow-float-client)] sm:p-6">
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
              <p className="truncate text-lg font-semibold sm:text-xl">{me.user.name}</p>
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
          {me.user.proxyjob_id && (
            <ProxyJobIdBadge
              proxyjobId={me.user.proxyjob_id}
              variant="inverted"
              className="mt-4 w-full"
            />
          )}
        </section>

        {/* Espaces activés */}
        <section className="soft-card p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Mes espaces activés</h2>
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
                <p className="text-sm font-semibold text-slate-900">Client</p>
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
                <p className="text-sm font-semibold text-slate-900">Jobeur</p>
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
                  <p className="text-sm font-semibold text-slate-900">Devenir Jobeur</p>
                  <p className="text-xs text-slate-600">
                    Proposez vos services à proximité avec le même compte.
                  </p>
                </div>
              </div>
              <Link
                href="/devenir-artisan"
                className="pj-btn mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-artisan-400"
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
                  <p className="text-sm font-semibold text-slate-900">Activer l&apos;espace Client</p>
                  <p className="text-xs text-slate-600">
                    Trouvez des jobeurs près de chez vous avec le même compte.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={activateClientSpace}
                disabled={activating === "client"}
                className="pj-btn mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
              >
                <KeyRound size={15} /> {activating === "client" ? "Activation…" : "Activer mon espace Client"}
              </button>
            </div>
          )}

          {hasArtisan && (
            <Link
              href="/artisan/profil"
              className="pj-interactive mt-3.5 flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:-translate-y-0.5 hover:bg-slate-100 hover:shadow-xs"
            >
              <Wrench size={16} className="text-amber-700" /> Gérer mon profil professionnel
            </Link>
          )}
        </section>

        {/* Bouton Paramètres et panneau complet */}
        <section className="soft-card overflow-hidden">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-expanded={settingsOpen}
            aria-controls="settings-panel"
            className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors duration-200 ease-in-out hover:bg-slate-50/90"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600 ring-1 ring-client-100/80">
                <Settings size={19} aria-hidden="true" />
              </span>
              <div>
                <p className="font-display text-base font-bold text-slate-900">Paramètres</p>
                <p className="text-xs text-slate-600">
                  Modifications de profil, devise, téléphone, adresse email et mot de passe oublié
                </p>
              </div>
            </div>
            <ChevronDown
              size={20}
              aria-hidden="true"
              className={`shrink-0 text-slate-500 transition-transform duration-200 ${settingsOpen ? "rotate-180 text-client-600" : ""}`}
            />
          </button>

          {settingsOpen && (
            <div id="settings-panel" className="animate-pj-slide space-y-4 border-t border-slate-100 p-5 sm:p-6">
              {me.user.proxyjob_id && (
                <div className="space-y-1.5">
                  <ProxyJobIdBadge proxyjobId={me.user.proxyjob_id} />
                  <p className="px-1 text-[11px] text-slate-500">
                    Cet identifiant numérique officiel est permanent et commun à vos espaces Client et Jobeur. Il ne peut ni être modifié ni supprimé.
                  </p>
                </div>
              )}
              {/* Raccourcis de sections dans Paramètre */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => openSection("profile")}
                  aria-expanded={activeSection === "profile"}
                  className={`pj-interactive flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    activeSection === "profile"
                      ? "border-client-500 bg-client-50 text-client-700 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <UserPen size={16} aria-hidden="true" />
                    Modifications de profil
                  </span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${activeSection === "profile" ? "rotate-180" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("currency")}
                  aria-expanded={activeSection === "currency"}
                  className={`pj-interactive flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    activeSection === "currency"
                      ? "border-client-500 bg-client-50 text-client-700 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Coins size={16} aria-hidden="true" />
                    Devise ({currencySymbol(activeCurrency)})
                  </span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${activeSection === "currency" ? "rotate-180" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("phone")}
                  aria-expanded={activeSection === "phone"}
                  className={`pj-interactive flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    activeSection === "phone"
                      ? "border-client-500 bg-client-50 text-client-700 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Phone size={16} aria-hidden="true" />
                    Modifier le numéro de téléphone
                  </span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${activeSection === "phone" ? "rotate-180" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("email")}
                  aria-expanded={activeSection === "email"}
                  className={`pj-interactive flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    activeSection === "email"
                      ? "border-client-500 bg-client-50 text-client-700 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Mail size={16} aria-hidden="true" />
                    Modifier l&apos;email
                  </span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${activeSection === "email" ? "rotate-180" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => openSection("password")}
                  aria-expanded={activeSection === "password"}
                  className={`pj-interactive flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
                    activeSection === "password"
                      ? "border-client-500 bg-client-50 text-client-700 shadow-xs"
                      : "border-slate-200/80 bg-white text-slate-700 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-xs"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <LockKeyhole size={16} aria-hidden="true" />
                    Mot de passe oublié
                  </span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${activeSection === "password" ? "rotate-180" : ""}`} />
                </button>
              </div>

              {/* 1. Modifications de profil : Photo (bouton seul sans photo) + Informations personnelles */}
              {activeSection === "profile" && (
                <div className="animate-pj-fade space-y-5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
                  <div>
                    <h2 className="mb-2.5 text-sm font-bold text-slate-900">Photo de profil</h2>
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
                    <h2 className="text-sm font-bold text-slate-900">Informations personnelles</h2>

                    <div>
                      <label htmlFor="profil-name" className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Nom complet
                      </label>
                      <input
                        id="profil-name"
                        maxLength={100}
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
                        <label htmlFor="profil-city" className="block text-sm font-semibold text-slate-700">
                          Ville
                        </label>
                        <button
                          type="button"
                          onClick={locateMe}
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
                      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                        {error}
                      </p>
                    )}
                    {saved && (
                      <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
                        <CheckCircle2 size={16} /> Profil enregistré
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
                </div>
              )}

              {/* Devise d'affichage (Franc CFA par défaut, Euro, Dollar) */}
              {activeSection === "currency" && (
                <div className="animate-pj-fade space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Devise d&apos;affichage</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Le Franc CFA (FCFA) est sélectionné par défaut. Choisissez la devise affichée pour vos budgets et tarifs :
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="group" aria-label="Choix de la devise">
                    {CURRENCY_OPTIONS.map((opt) => {
                      const selected = activeCurrency === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          disabled={currencyBusy}
                          aria-pressed={selected}
                          onClick={() => selectCurrency(opt.code)}
                          className={`pj-interactive flex min-h-14 flex-col items-start justify-between gap-1 rounded-2xl border p-3.5 text-left transition disabled:opacity-60 ${
                            selected
                              ? "border-client-500 bg-client-50 text-client-900 ring-2 ring-client-200"
                              : "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="font-display text-base font-bold">{opt.symbol}</span>
                            {selected ? (
                              <CheckCircle2 size={16} aria-hidden="true" className="text-client-600" />
                            ) : opt.code === "XOF" ? (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                Par défaut
                              </span>
                            ) : null}
                          </div>
                          <span className="text-xs font-semibold">{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  {currencyError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                      {currencyError}
                    </p>
                  )}
                  {currencySaved && (
                    <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
                      <CheckCircle2 size={16} /> {currencySaved}
                    </p>
                  )}
                </div>
              )}

              {/* 2. Modification de numéro de téléphone & vérification SMS OTP */}
              {activeSection === "phone" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (phoneOtpStep) void confirmPhoneOtp();
                    else void savePhone();
                  }}
                  className="animate-pj-fade space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Numéro de téléphone &amp; SMS OTP</h2>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Numéro actuel : {me.user.phone || "Aucun numéro enregistré"}
                      </p>
                    </div>
                    {me.user.phone && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          me.user.phoneVerified
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                            : "bg-artisan-100 text-amber-900 ring-1 ring-artisan-300"
                        }`}
                      >
                        <CheckCircle2 size={12} aria-hidden="true" />
                        {me.user.phoneVerified ? "Vérifié par SMS" : "Non vérifié par SMS"}
                      </span>
                    )}
                  </div>
                  <div>
                    <label htmlFor="param-phone" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Numéro au format international {me.user.email ? "(facultatif)" : ""}
                    </label>
                    <input
                      id="param-phone"
                      type="tel"
                      maxLength={30}
                      placeholder="+229 01 97 00 00 00"
                      className={inputCls}
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (phoneError) setPhoneError("");
                        if (phoneSaved) setPhoneSaved("");
                        if (phoneOtpStep) setPhoneOtpStep(null);
                      }}
                    />
                  </div>

                  {phoneOtpStep && (
                    <div className="animate-pj-fade space-y-2.5 rounded-2xl border border-client-200 bg-white p-3.5">
                      <label htmlFor="param-phone-otp" className="block text-xs font-semibold text-slate-800">
                        Code SMS à 6 chiffres envoyé à {phoneOtpStep.e164}
                      </label>
                      <input
                        id="param-phone-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        className={`${inputCls} font-sans tabular-nums text-center text-lg tracking-[0.35em]`}
                        value={phoneOtpCode}
                        onChange={(e) => {
                          setPhoneOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                          if (phoneError) setPhoneError("");
                        }}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={phoneOtpBusy || phoneOtpCode.length !== 6}
                          className="pj-btn min-h-11 flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {phoneOtpBusy ? "Validation…" : "Confirmer le code SMS"}
                        </button>
                        <button
                          type="button"
                          disabled={phoneOtpBusy}
                          onClick={() => {
                            setPhoneOtpStep(null);
                            setPhoneOtpCode("");
                          }}
                          className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}

                  {phoneError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                      {phoneError}
                    </p>
                  )}
                  {phoneSaved && (
                    <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
                      <CheckCircle2 size={16} /> {phoneSaved}
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => void sendPhoneOtp()}
                      disabled={phoneOtpBusy || phoneBusy || !(phoneInput || me.user.phone || "").trim()}
                      className="pj-btn min-h-11 rounded-2xl border border-client-300 bg-client-50 px-4 py-3 text-sm font-semibold text-client-800 hover:bg-client-100 disabled:opacity-60"
                    >
                      <MessageSquareCode size={16} aria-hidden="true" />
                      {phoneOtpBusy ? "Envoi SMS…" : phoneOtpStep ? "Renvoyer le code SMS" : "Vérifier par SMS (OTP)"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void savePhone()}
                      disabled={phoneBusy || phoneOtpBusy}
                      className="pj-btn min-h-11 rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
                    >
                      {phoneBusy ? "Enregistrement…" : "Enregistrer le numéro"}
                    </button>
                  </div>
                  <div id="profil-phone-recaptcha" aria-hidden="true" />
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
                    <h2 className="text-sm font-bold text-slate-900">Modification d&apos;adresse email</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Email actuel : {me.user.email || "Aucun email associé"}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="param-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Nouvelle adresse email
                    </label>
                    <input
                      id="param-email"
                      type="email"
                      maxLength={160}
                      autoComplete="email"
                      placeholder="nouveau@exemple.com"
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
                      <label htmlFor="param-email-pass" className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Mot de passe actuel <span className="font-medium text-slate-500">(si compte par email)</span>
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
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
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
                    className="pj-btn min-h-11 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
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
                    <h2 className="text-sm font-bold text-slate-900">Mot de passe oublié</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Recevez un lien sécurisé par email pour définir un nouveau mot de passe.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="param-reset-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Adresse email de réinitialisation
                    </label>
                    <input
                      id="param-reset-email"
                      type="email"
                      autoComplete="email"
                      placeholder="nom@exemple.com"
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
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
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
                    className="pj-btn min-h-11 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
                  >
                    {resetBusy ? "Envoi du lien…" : "Envoyer le lien de réinitialisation"}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        {/* Page Aide après Paramètres */}
        <section>
          <Link
            href="/aide"
            className="soft-card-hover flex items-center gap-3.5 p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600 ring-1 ring-client-100/80">
              <HelpCircle size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-bold text-slate-900">Aide</p>
              <p className="text-xs text-slate-600">
                Comprendre l&apos;interface ProxyJob et utiliser chaque fonctionnalité pas à pas
              </p>
            </div>
            <ArrowRight size={17} className="shrink-0 text-slate-500" aria-hidden="true" />
          </Link>
        </section>

        {me.isAdmin && (
          <section>
            <Link
              href="/admin"
              className="soft-card-hover flex items-center gap-3.5 border border-client-200/80 bg-client-50/40 p-5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-bold text-slate-900">
                  Administration ProxyJob
                </p>
                <p className="text-xs text-slate-600">
                  Rechercher un membre par identifiant PJ-XXXXXXXX, suivre les prestations et signalements
                </p>
              </div>
              <ArrowRight size={17} className="shrink-0 text-client-600" aria-hidden="true" />
            </Link>
          </section>
        )}

        {/* Tout en bas : Mise en garde & Déconnexion avec confirmation */}
        <section className="space-y-3 pt-2">
          <Link
            href="/securite"
            className="soft-card-hover flex items-center gap-3 rounded-3xl border border-emerald-200/80 bg-emerald-50/85 p-4"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-emerald-900">Mise en garde & conseils de sécurité</p>
              <p className="text-xs text-emerald-700">Lire les recommandations ProxyJob avant toute prestation</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-emerald-700" aria-hidden="true" />
          </Link>

          {confirmLogout ? (
            <div className="animate-pj-fade space-y-3 rounded-3xl border border-red-200 bg-red-50/90 p-4">
              <p className="text-center text-sm font-semibold text-red-800">
                Confirmer la déconnexion de votre compte ?
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  disabled={loggingOut}
                  className="pj-interactive min-h-11 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={logout}
                  disabled={loggingOut}
                  className="pj-btn min-h-11 rounded-2xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <LogOut size={15} className={loggingOut ? "animate-pulse" : ""} />
                  {loggingOut ? "Déconnexion…" : "Confirmer"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              disabled={loggingOut}
              className="pj-interactive flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50 px-4 py-3.5 text-sm font-semibold text-red-700 hover:-translate-y-0.5 hover:bg-red-100/80 hover:shadow-xs disabled:opacity-60"
            >
              <LogOut size={16} />
              Se déconnecter
            </button>
          )}
        </section>
      </main>

      {avatarView && form.avatar && (
        <Lightbox images={[{ src: form.avatar, alt: me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
