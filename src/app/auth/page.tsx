"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { setToken, cacheMe, captureUrlToken } from "@/lib/api-client";
import { Spinner } from "@/components/ui";
import {
  registerFirebase,
  loginFirebase,
  loginWithGoogleFirebase,
  completeGoogleProfileFirebase,
  resetPasswordFirebase,
} from "@/lib/firebase-service";
import { validateContact, validatePhone } from "@/lib/validation";
import { AUTRES, CATEGORIES } from "@/lib/constants";
import type { Space } from "@/lib/types";
import { BackButton } from "@/components/BackButton";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  MailCheck,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";

type Mode = "login" | "signup";
type RoleChoice = "client" | "artisan" | "both";

const ROLE_CARDS = [
  {
    role: "client" as RoleChoice,
    icon: Home,
    title: "Client",
    desc: "Je cherche un jobeur qualifié près de chez moi",
    style: "border-client-200 bg-client-50/80",
    ringStyle: "ring-client-500",
    iconStyle: "bg-client-600 text-white",
  },
  {
    role: "artisan" as RoleChoice,
    icon: Wrench,
    title: "Jobeur",
    desc: "Je propose mes services et réponds aux demandes",
    style: "border-artisan-300 bg-artisan-50",
    ringStyle: "ring-artisan-500",
    iconStyle: "bg-artisan-500 text-slate-950",
  },
  {
    role: "both" as RoleChoice,
    icon: Users,
    title: "Les deux",
    desc: "Client aujourd'hui, jobeur demain — un seul compte",
    style: "border-slate-200 bg-white",
    ringStyle: "ring-slate-900",
    iconStyle: "bg-slate-900 text-white",
  },
];

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC]"><Spinner /></div>}>
      <AuthView />
    </Suspense>
  );
}

function AuthView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>("signup");
  const [step, setStep] = useState(1);
  const [role, setRole] = useState<RoleChoice>("client");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [showSignupPwd, setShowSignupPwd] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [isGoogleCompletion, setIsGoogleCompletion] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [createdContact, setCreatedContact] = useState<{ kind: "email" | "phone"; value: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    contact: "",
    password: "",
    activity: "Plomberie",
    customActivity: "",
    entityType: "particulier",
    companyName: "",
  });
  const [accepted, setAccepted] = useState(false);
  const [registeredSpaces, setRegisteredSpaces] = useState<Space[]>([]);
  const [login, setLogin] = useState({ contact: "", password: "" });

  useEffect(() => {
    captureUrlToken();
    const m = searchParams.get("mode");
    if (m === "login" || m === "signup") setMode(m);
  }, [searchParams]);

  const goHome = (spaces: Space[]) => {
    const home = spaces.includes("client") ? "/client" : "/artisan";
    router.replace(home);
  };

  async function submitRegister() {
    setError("");
    if (!form.name.trim()) {
      setError("Veuillez saisir votre nom complet.");
      return;
    }
    const contactCheck = validateContact(form.contact);
    if (!contactCheck.ok) {
      setError(contactCheck.error);
      return;
    }
    if (!form.password || form.password.length < 6) {
      setError("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    const resolvedActivity =
      form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (role !== "client" && form.activity === AUTRES && !resolvedActivity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    if (role !== "client" && form.entityType === "entreprise" && !form.companyName.trim()) {
      setError("Saisissez la raison sociale de votre entreprise.");
      return;
    }
    setLoading(true);
    try {
      const res = await registerFirebase({
        name: form.name,
        contact: contactCheck.value,
        password: form.password,
        role,
        activity: resolvedActivity,
        entityType: form.entityType as "particulier" | "entreprise",
        companyName: form.companyName,
      });
      setToken(res.token);
      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      setCreatedContact({ kind: contactCheck.kind, value: contactCheck.value });
      setRegisteredSpaces(res.spaces);
      setLoading(false);
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitGoogle() {
    setError("");
    setGoogleLoading(true);
    try {
      const res = await loginWithGoogleFirebase();
      setToken(res.token);

      if (res.needsProfileCompletion || !res.spaces || res.spaces.length === 0) {
        setIsGoogleCompletion(true);
        setGoogleEmail(res.user.email || "");
        setMode("signup");
        setStep(1);
        setForm((prev) => ({
          ...prev,
          name: res.user.name || prev.name,
          contact: res.user.phone || "",
        }));
        setGoogleLoading(false);
        return;
      }

      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      goHome(res.spaces);
    } catch (e: unknown) {
      const err = e as { code?: string; message?: string };
      if (err.code === "auth/popup-closed-by-user") {
        setError("La fenêtre de connexion Google a été fermée avant la fin de l'authentification.");
      } else if (err.code === "auth/popup-blocked") {
        setError("La fenêtre pop-up Google a été bloquée par votre navigateur. Autorisez les fenêtres pop-up.");
      } else if (err.code === "auth/account-exists-with-different-credential") {
        setError("Un compte existe déjà avec cette adresse email en utilisant un autre mode de connexion.");
      } else if (err.code === "auth/network-request-failed") {
        setError("Problème réseau. Vérifiez votre connexion internet et réessayez.");
      } else if (err.code === "auth/cancelled-popup-request") {
        // Ignorer si un autre popup a été ouvert
      } else if (err.code === "auth/configuration-not-found" || err.code === "auth/operation-not-allowed") {
        setError("L'authentification Google n'est pas encore activée dans la console Firebase (Authentication > Mode de connexion).");
      } else {
        setError(err.message || "Échec de la connexion avec Google. Veuillez réessayer.");
      }
      setGoogleLoading(false);
    }
  }

  async function submitGoogleCompletion() {
    setError("");
    if (!form.name.trim()) {
      setError("Le nom complet est requis.");
      return;
    }
    let normalizedPhone = "";
    if (form.contact.trim()) {
      const phoneCheck = validatePhone(form.contact);
      if (!phoneCheck.ok) {
        setError(phoneCheck.error);
        return;
      }
      normalizedPhone = phoneCheck.value;
    }

    const resolvedActivity =
      form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (role !== "client" && form.activity === AUTRES && !resolvedActivity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    if (role !== "client" && form.entityType === "entreprise" && !form.companyName.trim()) {
      setError("Saisissez la raison sociale de votre entreprise.");
      return;
    }

    setLoading(true);
    try {
      const res = await completeGoogleProfileFirebase({
        role,
        phone: normalizedPhone,
        name: form.name,
        activity: resolvedActivity,
        entityType: form.entityType as "particulier" | "entreprise",
        companyName: form.companyName,
      });

      setToken(res.token);
      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      setCreatedContact(
        normalizedPhone
          ? { kind: "phone", value: normalizedPhone }
          : { kind: "email", value: res.user.email || googleEmail }
      );
      setRegisteredSpaces(res.spaces);
      setLoading(false);
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitLogin() {
    setError("");
    const contactCheck = validateContact(login.contact);
    if (!contactCheck.ok) {
      setError(contactCheck.error);
      return;
    }
    if (!login.password) {
      setError("Mot de passe requis.");
      return;
    }
    setLoading(true);
    try {
      const res = await loginFirebase(contactCheck.value, login.password);
      setToken(res.token);
      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      goHome(res.spaces);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitForgotPassword() {
    setError("");
    setForgotMessage("");
    setResetLoading(true);
    try {
      await resetPasswordFirebase(login.contact);
      setForgotMessage("Un lien de réinitialisation a été envoyé à votre adresse email.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setResetLoading(false);
    }
  }

  const inputCls =
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100";

  return (
    <div className="min-h-dvh bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref="/bienvenue" />
            <h1 className="text-lg font-extrabold text-slate-900">
              {mode === "login" ? "Connexion" : "Inscription"}
            </h1>
          </div>
          <Link href="/bienvenue" className="hidden sm:block">
            <img src="/images/proxyjob-full.webp" alt="ProxyJob" width={120} height={40} className="h-7 w-auto object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto grid max-w-5xl grid-cols-1 items-start gap-8 px-4 py-6 pb-16 sm:px-6 lg:grid-cols-12 lg:py-10">
        {/* Panneau marque latéral desktop */}
        <aside className="soft-card hidden p-7 lg:col-span-5 lg:block">
          <div className="flex items-center gap-3.5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-200/70">
              <img src="/images/proxyjob-square.webp" alt="ProxyJob" width={56} height={56} className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="text-xl font-extrabold text-slate-900">
                Proxy<span className="text-client-600">Job</span>
              </p>
              <p className="text-xs font-semibold text-slate-500">Services locaux de confiance</p>
            </div>
          </div>
          <p className="mt-5 text-sm leading-relaxed text-slate-600">
            Rejoignez une communauté locale fondée sur la confiance, la rapidité et la transparence. Un seul compte vous
            donne accès aux deux univers :
          </p>
          <div className="mt-5 space-y-3">
            <div className="flex items-center gap-3 rounded-2xl border border-client-100 bg-client-50/70 p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white">
                <Home size={18} />
              </span>
              <div>
                <p className="text-sm font-extrabold text-slate-900">Espace Client (Bleu)</p>
                <p className="text-xs text-slate-600">Recherchez, comparez et publiez vos besoins</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-artisan-200 bg-artisan-50 p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950">
                <Wrench size={18} />
              </span>
              <div>
                <p className="text-sm font-extrabold text-slate-900">Espace Jobeur (Jaune)</p>
                <p className="text-xs text-slate-600">Trouvez des missions proches et développez votre activité</p>
              </div>
            </div>
          </div>
          <div className="mt-6 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            <ShieldCheck size={17} className="shrink-0 text-emerald-600" />
            Échanges sécurisés et profils contrôlés
          </div>
        </aside>

        {/* Formulaire principal */}
        <section className="mx-auto w-full max-w-md lg:col-span-7 lg:max-w-lg">
          <div className="soft-card p-5 sm:p-7">
            <div role="tablist" aria-label="Mode d'authentification" className="mb-6 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
              {(["signup", "login"] as Mode[]).map((m) => (
                <button
                  key={m}
                  id={`tab-${m}`}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  aria-controls={`panel-${m}`}
                  onClick={() => {
                    setMode(m);
                    setError("");
                    setForgotMessage("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      setMode(m === "signup" ? "login" : "signup");
                      setError("");
                    }
                  }}
                  className={`min-h-11 rounded-xl py-2.5 text-sm font-bold transition ${
                    mode === m ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {m === "signup" ? "Créer un compte" : "Me connecter"}
                </button>
              ))}
            </div>

            {mode === "login" ? (
              <form
                id="panel-login"
                role="tabpanel"
                aria-labelledby="tab-login"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitLogin();
                }}
                noValidate
                className="animate-pj-fade space-y-4"
              >
                {forgotMessage && (
                  <div role="status" className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
                    <MailCheck size={17} className="shrink-0" />
                    <span>{forgotMessage}</span>
                  </div>
                )}
                <div>
                  <label htmlFor="login-contact" className="mb-1.5 block text-sm font-bold text-slate-700">
                    Email ou numéro de téléphone
                  </label>
                  <input
                    id="login-contact"
                    className={inputCls}
                    type="text"
                    autoComplete="username"
                    placeholder="vous@exemple.fr ou 06 45 78 90 12"
                    value={login.contact}
                    onChange={(e) => {
                      setLogin({ ...login, contact: e.target.value });
                      if (error) setError("");
                      if (forgotMessage) setForgotMessage("");
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="mb-1.5 block text-sm font-bold text-slate-700">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      className={`${inputCls} pr-12`}
                      type={showLoginPwd ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={login.password}
                      onChange={(e) => {
                        setLogin({ ...login, password: e.target.value });
                        if (error) setError("");
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPwd(!showLoginPwd)}
                      aria-label={showLoginPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:text-slate-700"
                    >
                      {showLoginPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={submitForgotPassword}
                  disabled={resetLoading || loading}
                  className="inline-flex min-h-11 items-center text-sm font-bold text-client-600 hover:underline disabled:opacity-60"
                >
                  {resetLoading ? "Envoi du lien…" : "Mot de passe oublié ?"}
                </button>
                {error && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 font-bold text-white shadow-md transition-transform duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
                >
                  {loading ? "Connexion…" : "Me connecter"} <ArrowRight size={18} />
                </button>

                <div className="my-4 flex items-center gap-3">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">ou</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={submitGoogle}
                  disabled={loading || googleLoading}
                  className="flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-3.5 font-bold text-slate-700 shadow-xs transition-transform duration-150 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
                >
                  {googleLoading ? (
                    <span className="flex items-center gap-2 text-sm text-slate-600">
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-client-600 border-t-transparent" />
                      Connexion Google en cours…
                    </span>
                  ) : (
                    <>
                      <GoogleIcon />
                      <span>Continuer avec Google</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div id="panel-signup" role="tabpanel" aria-labelledby="tab-signup" className="animate-pj-fade">
                <div aria-live="polite" className="mb-6 flex flex-col items-center gap-2">
                  <div className="flex items-center justify-center gap-1.5">
                    {[1, 2, 3].map((s) => (
                      <span
                        key={s}
                        className={`h-1.5 rounded-full transition-all ${s === step ? "w-7 bg-client-600" : "w-3 bg-slate-200"}`}
                      />
                    ))}
                  </div>
                  <p className="text-xs font-bold text-slate-400">
                    Étape {step} sur 3 · {step === 1 ? "Rôle" : step === 2 ? "Coordonnées" : "Finalisation"}
                  </p>
                </div>

                {step === 1 && (
                  <div className="space-y-4">
                    {!isGoogleCompletion && (
                      <>
                        <button
                          type="button"
                          onClick={submitGoogle}
                          disabled={loading || googleLoading}
                          className="flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-3.5 font-bold text-slate-700 shadow-xs transition-transform duration-150 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60"
                        >
                          {googleLoading ? (
                            <span className="flex items-center gap-2 text-sm text-slate-600">
                              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-client-600 border-t-transparent" />
                              Connexion Google en cours…
                            </span>
                          ) : (
                            <>
                              <GoogleIcon />
                              <span>S&apos;inscrire avec Google</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-3">
                          <span className="h-px flex-1 bg-slate-200" />
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">ou avec email / téléphone</span>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                      </>
                    )}

                    {isGoogleCompletion && (
                      <div className="rounded-2xl border border-client-100 bg-client-50/70 p-4">
                        <p className="text-xs font-semibold text-client-800">
                          Compte Google authentifié : <strong>{googleEmail}</strong>
                        </p>
                        <p className="mt-1 text-xs text-client-600">
                          Choisissez comment vous souhaitez utiliser ProxyJob pour finaliser votre inscription.
                        </p>
                      </div>
                    )}

                    <div className="space-y-3">
                      <p className="text-sm font-bold text-slate-700">Comment souhaitez-vous utiliser ProxyJob ?</p>
                      {ROLE_CARDS.map((c) => (
                        <button
                          key={c.role}
                          type="button"
                          aria-pressed={role === c.role}
                          onClick={() => setRole(c.role)}
                          className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition-transform duration-150 active:scale-[0.98] ${
                            role === c.role
                              ? `${c.style} border-transparent ring-2 ${c.ringStyle}`
                              : "border-slate-100 bg-slate-50/50 hover:bg-white"
                          }`}
                        >
                          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-xs ${c.iconStyle}`}>
                            <c.icon size={22} />
                          </span>
                          <span>
                            <span className="block font-extrabold text-slate-900">{c.title}</span>
                            <span className="block text-xs text-slate-500">{c.desc}</span>
                          </span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setStep(2);
                        }}
                        className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 font-bold text-white shadow-md transition-transform duration-150 hover:brightness-110 active:scale-[0.98]"
                      >
                        Continuer <ArrowRight size={18} />
                      </button>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isGoogleCompletion) submitGoogleCompletion();
                      else submitRegister();
                    }}
                    noValidate
                    className="space-y-4"
                  >
                    {isGoogleCompletion && (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                        <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
                        <div>
                          <p className="text-xs font-extrabold text-emerald-900">Authentification Google réussie</p>
                          <p className="mt-1 text-xs text-emerald-700">
                            Complétez votre nom et, si vous le souhaitez, ajoutez votre numéro de téléphone (facultatif) pour finaliser votre inscription.
                          </p>
                        </div>
                      </div>
                    )}

                    <div>
                      <label htmlFor="signup-name" className="mb-1.5 block text-sm font-bold text-slate-700">
                        Nom complet
                      </label>
                      <input
                        id="signup-name"
                        className={inputCls}
                        autoComplete="name"
                        placeholder="Marie Dupont"
                        value={form.name}
                        onChange={(e) => {
                          setForm({ ...form, name: e.target.value });
                          if (error) setError("");
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="signup-contact" className="mb-1.5 block text-sm font-bold text-slate-700">
                        {isGoogleCompletion
                          ? "Numéro de téléphone (facultatif)"
                          : "Email ou numéro de téléphone"}
                      </label>
                      <input
                        id="signup-contact"
                        className={inputCls}
                        type={isGoogleCompletion ? "tel" : "text"}
                        autoComplete={isGoogleCompletion ? "tel" : "username"}
                        placeholder={isGoogleCompletion ? "06 45 78 90 12 (facultatif)" : "vous@exemple.fr ou 06 45 78 90 12"}
                        value={form.contact}
                        onChange={(e) => {
                          setForm({ ...form, contact: e.target.value });
                          if (error) setError("");
                        }}
                      />
                      {isGoogleCompletion ? (
                        <p className="mt-1 text-xs text-slate-500">
                          Facultatif — vous pourrez l&apos;ajouter ou le modifier plus tard depuis votre profil.
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-slate-500">Email ou numéro au choix.</p>
                      )}
                    </div>

                    {!isGoogleCompletion && (
                      <div>
                        <label htmlFor="signup-password" className="mb-1.5 block text-sm font-bold text-slate-700">
                          Mot de passe
                        </label>
                        <div className="relative">
                          <input
                            id="signup-password"
                            className={`${inputCls} pr-12`}
                            type={showSignupPwd ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="6 caractères minimum"
                            value={form.password}
                            onChange={(e) => {
                              setForm({ ...form, password: e.target.value });
                              if (error) setError("");
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSignupPwd(!showSignupPwd)}
                            aria-label={showSignupPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:text-slate-700"
                          >
                            {showSignupPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>
                    )}

                    {role !== "client" && (
                      <>
                        <div>
                          <label htmlFor="signup-activity" className="mb-1.5 block text-sm font-bold text-slate-700">
                            Votre activité
                          </label>
                          <select
                            id="signup-activity"
                            className={inputCls}
                            value={form.activity}
                            onChange={(e) => {
                              setForm({ ...form, activity: e.target.value });
                              if (error) setError("");
                            }}
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c.name} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          {form.activity === AUTRES && (
                            <input
                              id="signup-custom-activity"
                              aria-label="Précisez votre activité"
                              className={`${inputCls} mt-2`}
                              placeholder="Précisez votre activité (ex. serrurier, vétérinaire…)"
                              value={form.customActivity}
                              onChange={(e) => {
                                setForm({ ...form, customActivity: e.target.value });
                                if (error) setError("");
                              }}
                            />
                          )}
                        </div>
                        <div>
                          <span className="mb-1.5 block text-sm font-bold text-slate-700">Vous êtes…</span>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                ["particulier", "Particulier"],
                                ["entreprise", "Entreprise"],
                              ] as const
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                aria-pressed={form.entityType === val}
                                onClick={() => setForm({ ...form, entityType: val })}
                                className={`min-h-11 rounded-2xl border-2 px-4 py-2.5 text-sm font-bold transition ${
                                  form.entityType === val
                                    ? "border-artisan-500 bg-artisan-50 text-slate-900"
                                    : "border-slate-100 bg-slate-50/70 text-slate-500"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        {form.entityType === "entreprise" && (
                          <div>
                            <label htmlFor="signup-company" className="mb-1.5 block text-sm font-bold text-slate-700">
                              Raison sociale
                            </label>
                            <input
                              id="signup-company"
                              className={inputCls}
                              placeholder="Nom de l'entreprise"
                              value={form.companyName}
                              onChange={(e) => {
                                setForm({ ...form, companyName: e.target.value });
                                if (error) setError("");
                              }}
                            />
                          </div>
                        )}
                      </>
                    )}

                    {error && (
                      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">
                        {error}
                      </p>
                    )}
                    <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          setStep(1);
                        }}
                        className="min-h-12 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 font-bold text-slate-600 transition active:scale-95"
                      >
                        Retour
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 font-bold text-white shadow-md transition-transform duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
                      >
                        {loading
                          ? isGoogleCompletion
                            ? "Enregistrement…"
                            : "Création…"
                          : isGoogleCompletion
                          ? "Finaliser mon inscription"
                          : "Créer mon compte"}{" "}
                        <ArrowRight size={18} />
                      </button>
                    </div>
                  </form>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                      <CheckCircle2 size={38} className="mx-auto text-emerald-600" />
                      <p className="mt-2 text-base font-extrabold text-emerald-900">Compte créé !</p>
                      {isGoogleCompletion && createdContact?.kind === "email" && (
                        <p className="mt-1 text-xs text-emerald-800">
                          Votre compte Google <strong>{createdContact.value}</strong> est vérifié et prêt à être utilisé.
                        </p>
                      )}
                      {!isGoogleCompletion && createdContact?.kind === "email" && (
                        <p className="mt-1 text-xs text-emerald-800">
                          Un email de vérification a été envoyé à <strong>{createdContact.value}</strong>.
                        </p>
                      )}
                      {createdContact?.kind === "phone" && (
                        <p className="mt-1 text-xs text-slate-600">
                          Numéro enregistré : <strong>{createdContact.value}</strong> (vérification SMS en attente).
                        </p>
                      )}
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                      <div className="flex items-start gap-3">
                        <ShieldCheck size={22} className="mt-0.5 shrink-0 text-emerald-600" />
                        <div className="text-sm leading-relaxed text-slate-600">
                          <p className="font-extrabold text-slate-900">Un dernier point : votre sécurité</p>
                          <p className="mt-1">
                            Consultez toujours les profils et les avis, échangez sur la messagerie ProxyJob et signalez
                            tout comportement abusif.
                          </p>
                          <Link
                            href="/securite"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-block font-bold text-client-600 underline"
                          >
                            Lire la mise en garde complète
                          </Link>
                        </div>
                      </div>
                      <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 text-sm font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={accepted}
                          onChange={(e) => setAccepted(e.target.checked)}
                          className="mt-0.5 h-5 w-5 rounded accent-client-600"
                        />
                        <span>J&apos;ai lu et j&apos;accepte les consignes de sécurité et d&apos;utilisation de ProxyJob.</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={!accepted}
                      onClick={() => goHome(registeredSpaces)}
                      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 font-bold text-white shadow-md transition-transform duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                    >
                      Accéder à mon espace <ArrowRight size={18} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
    </svg>
  );
}
