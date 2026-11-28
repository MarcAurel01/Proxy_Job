"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, setToken, getToken, cacheMe } from "@/lib/api-client";
import { registerFirebase, loginFirebase, loginWithGoogleFirebase, completeGoogleProfileFirebase } from "@/lib/firebase-service";
import { AUTRES, CATEGORIES } from "@/lib/constants";
import type { AuthResult, MeUser, Space } from "@/lib/types";
import {
  ArrowLeft,
  ArrowRight,
  Home,
  Wrench,
  Users,
  Mail,
  Phone,
  ShieldCheck,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";

type Mode = "login" | "signup";
type RoleChoice = "client" | "artisan" | "both";

const ROLE_CARDS = [
  { role: "client" as RoleChoice, icon: Home, title: "Client", desc: "Je cherche un artisan près de chez moi", style: "border-client-200 bg-client-50", iconStyle: "bg-client-600 text-white" },
  { role: "artisan" as RoleChoice, icon: Wrench, title: "Artisan", desc: "Je propose mes services et cherche des clients", style: "border-artisan-300 bg-artisan-50", iconStyle: "bg-artisan-500 text-gray-900" },
  { role: "both" as RoleChoice, icon: Users, title: "Les deux", desc: "Aujourd&apos;hui artisan, demain client — un seul compte", style: "border-gray-200 bg-white", iconStyle: "bg-gray-900 text-white" },
];

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signup");
  const [step, setStep] = useState(1);
  const [role, setRole] = useState<RoleChoice>("client");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [googleUserPending, setGoogleUserPending] = useState<MeUser | null>(null);
  const [isGoogleCompletion, setIsGoogleCompletion] = useState(false);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    activity: "Plomberie",
    customActivity: "",
    entityType: "particulier",
    companyName: "",
  });
  const [emailCode, setEmailCode] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [phoneSent, setPhoneSent] = useState(false);
  const [devCode, setDevCode] = useState<{ email?: string; phone?: string }>({});
  const [sending, setSending] = useState<"email" | "phone" | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [registeredSpaces, setRegisteredSpaces] = useState<Space[]>([]);
  const [login, setLogin] = useState({ email: "", password: "" });

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("mode");
    if (m === "login" || m === "signup") setMode(m);
  }, []);

  /**
   * Après inscription/connexion, on redirige vers le premier espace activé
   * (Client prioritaire s&apos;il est activé, sinon Artisan).
   */
  const goHome = (spaces: Space[]) => {
    const home = spaces.includes("client") ? "/client" : "/artisan";
    const token = getToken();
    if (token) {
      router.replace(`${home}?pj_t=${encodeURIComponent(token)}`);
    } else {
      router.replace(home);
    }
  };

  async function submitRegister() {
    setError("");
    if (!form.name || !form.email || !form.phone || !form.password) {
      setError("Veuillez remplir tous les champs.");
      return;
    }
    if (form.password.length < 6) {
      setError("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    const resolvedActivity =
      form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (form.activity === AUTRES && !resolvedActivity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    setLoading(true);
    try {
      const res = await registerFirebase({
        name: form.name,
        email: form.email,
        phone: form.phone,
        password: form.password,
        role,
        activity: resolvedActivity,
      });
      setToken(res.token);
      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      setRegisteredSpaces(res.spaces);
      goHome(res.spaces);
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

      // Si le profil nécessite d'être complété (nouveau compte Google ou compte sans rôle/téléphone)
      if (res.needsProfileCompletion || !res.user.phone || !res.spaces || res.spaces.length === 0) {
        setGoogleUserPending(res.user);
        setIsGoogleCompletion(true);
        setMode("signup");
        setStep(1); // Étape 1 : choix du rôle (Client, Artisan, ou les deux)
        setForm((prev) => ({
          ...prev,
          name: res.user.name || prev.name,
          email: res.user.email || prev.email,
          phone: res.user.phone || "",
        }));
        setGoogleLoading(false);
        return;
      }

      // Utilisateur existant avec profil complet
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
    if (!form.phone.trim()) {
      setError("Le numéro de téléphone est obligatoire pour finaliser votre compte.");
      return;
    }

    const resolvedActivity =
      form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (role !== "client" && form.activity === AUTRES && !resolvedActivity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }

    setLoading(true);
    try {
      const res = await completeGoogleProfileFirebase({
        role,
        phone: form.phone,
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
      setRegisteredSpaces(res.spaces);
      goHome(res.spaces);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitLogin() {
    setError("");
    if (!login.email || !login.password) {
      setError("Email et mot de passe requis.");
      return;
    }
    setLoading(true);
    try {
      const res = await loginFirebase(login.email, login.password);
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

  async function submitVerify() {
    setError("");
    if (!emailCode && !phoneCode) {
      setError("Saisissez au moins un code reçu.");
      return;
    }
    setLoading(true);
    try {
      await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ emailCode, phoneCode }) });
      setStep(4);
      setLoading(false);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function sendCode(channel: "email" | "phone") {
    setError("");
    setSending(channel);
    try {
      const res = await api<{ ok: boolean; code?: string }>(`/api/auth/otp`, {
        method: "POST",
        body: JSON.stringify({ channel }),
      });
      if (channel === "email") {
        setEmailSent(true);
        if (res.code) setDevCode((d) => ({ ...d, email: res.code }));
      } else {
        setPhoneSent(true);
        if (res.code) setDevCode((d) => ({ ...d, phone: res.code }));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(null);
    }
  }

  const inputCls =
    "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-client-500 focus:ring-2 focus:ring-client-100";

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-100">
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-4">
          <Link href="/bienvenue" className="rounded-full p-1.5 text-gray-600 hover:bg-gray-100">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-lg font-bold text-gray-900">{mode === "login" ? "Connexion" : "Inscription"}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-md px-5 py-6 pb-16">
        <div className="mb-6 grid grid-cols-2 rounded-2xl bg-gray-100 p-1">
          {(["signup", "login"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setError("");
                setForgot(false);
              }}
              className={`rounded-xl py-2.5 text-sm font-bold transition ${
                mode === m ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
              }`}
            >
              {m === "signup" ? "Créer un compte" : "Me connecter"}
            </button>
          ))}
        </div>

        {mode === "login" ? (
          <div className="space-y-4">
            {forgot && (
              <div className="rounded-2xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-700">
                📩 Un lien de réinitialisation a été envoyé à votre adresse email.
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-gray-700">Email</label>
              <input
                className={inputCls}
                type="email"
                placeholder="vous@exemple.fr"
                value={login.email}
                onChange={(e) => setLogin({ ...login, email: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-gray-700">Mot de passe</label>
              <div className="relative">
                <input
                  className={inputCls}
                  type={showPwd ? "text" : "password"}
                  placeholder="••••••••"
                  value={login.password}
                  onChange={(e) => setLogin({ ...login, password: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && submitLogin()}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd(!showPwd)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                >
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <button onClick={() => setForgot(true)} className="text-sm font-semibold text-client-600">
              Mot de passe oublié ?
            </button>
            {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
            <button
              onClick={submitLogin}
              disabled={loading || googleLoading}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95 disabled:opacity-60"
            >
              {loading ? "Connexion…" : "Me connecter"} <ArrowRight size={18} />
            </button>

            <div className="my-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-gray-200" />
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">ou</span>
              <span className="h-px flex-1 bg-gray-200" />
            </div>

            <button
              type="button"
              onClick={submitGoogle}
              disabled={loading || googleLoading}
              className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3.5 font-bold text-gray-700 shadow-sm transition hover:bg-gray-50 active:scale-95 disabled:opacity-60"
            >
              {googleLoading ? (
                <span className="flex items-center gap-2 text-sm text-gray-600">
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-client-600 border-t-transparent" />
                  Connexion Google en cours…
                </span>
              ) : (
                <>
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                    />
                  </svg>
                  <span>Continuer avec Google</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div>
            <div className="mb-6 flex items-center justify-center gap-1.5">
              {[1, 2, 3, 4].map((s) => (
                <span
                  key={s}
                  className={`h-1.5 rounded-full transition-all ${s === step ? "w-6 bg-client-600" : "w-3 bg-gray-200"}`}
                />
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-4">
                {!isGoogleCompletion && (
                  <>
                    <button
                      type="button"
                      onClick={submitGoogle}
                      disabled={loading || googleLoading}
                      className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-gray-200 bg-white px-6 py-3.5 font-bold text-gray-700 shadow-sm transition hover:bg-gray-50 active:scale-95 disabled:opacity-60"
                    >
                      {googleLoading ? (
                        <span className="flex items-center gap-2 text-sm text-gray-600">
                          <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-client-600 border-t-transparent" />
                          Connexion Google en cours…
                        </span>
                      ) : (
                        <>
                          <svg className="h-5 w-5" viewBox="0 0 24 24">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                            />
                          </svg>
                          <span>S&apos;inscrire avec Google</span>
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-3">
                      <span className="h-px flex-1 bg-gray-200" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">ou avec un email</span>
                      <span className="h-px flex-1 bg-gray-200" />
                    </div>
                  </>
                )}

                {isGoogleCompletion && (
                  <div className="rounded-2xl border border-client-100 bg-client-50/60 p-4">
                    <p className="text-xs font-semibold text-client-800">
                      Compte Google authentifié : <strong>{form.email}</strong>
                    </p>
                    <p className="mt-1 text-xs text-client-600">
                      Choisissez comment vous souhaitez utiliser ProxiJob pour finaliser votre inscription.
                    </p>
                  </div>
                )}

                <div className="space-y-3">
                  <p className="text-sm font-semibold text-gray-600">Comment souhaitez-vous utiliser ProxiJob ?</p>
                  {ROLE_CARDS.map((c) => (
                    <button
                      key={c.role}
                      onClick={() => setRole(c.role)}
                      className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition active:scale-95 ${
                        role === c.role ? `${c.style} border-transparent ring-2 ring-client-500` : "border-gray-100 bg-white"
                      }`}
                    >
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${c.iconStyle}`}>
                        <c.icon size={22} />
                      </span>
                      <span>
                        <span className="block font-bold text-gray-900">{c.title}</span>
                        <span className="block text-xs text-gray-500">{c.desc}</span>
                      </span>
                    </button>
                  ))}
                  <button
                    onClick={() => setStep(2)}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95"
                  >
                    Continuer <ArrowRight size={18} />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                {isGoogleCompletion && (
                  <div className="rounded-2xl border border-green-200 bg-green-50 p-4">
                    <p className="text-xs font-bold text-green-800">
                      ✓ Authentification Google réussie
                    </p>
                    <p className="mt-1 text-xs text-green-700">
                      Veuillez renseigner votre numéro de téléphone pour finaliser votre inscription.
                    </p>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-gray-700">Nom complet</label>
                  <input
                    className={inputCls}
                    placeholder="Marie Dupont"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700">Email</label>
                    <input
                      className={`${inputCls} ${isGoogleCompletion ? "bg-gray-100 text-gray-500 cursor-not-allowed" : ""}`}
                      type="email"
                      placeholder="vous@exemple.fr"
                      value={form.email}
                      disabled={isGoogleCompletion}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700">
                      Téléphone {isGoogleCompletion && <span className="text-red-500">*</span>}
                    </label>
                    <input
                      className={inputCls}
                      placeholder="06 12 34 56 78"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                </div>

                {!isGoogleCompletion && (
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700">Mot de passe</label>
                    <div className="relative">
                      <input
                        className={inputCls}
                        type={showPwd ? "text" : "password"}
                        placeholder="6 caractères minimum"
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd(!showPwd)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                      >
                        {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                )}

                {role !== "client" && (
                  <>
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-gray-700">Votre activité</label>
                      <select
                        className={inputCls}
                        value={form.activity}
                        onChange={(e) => setForm({ ...form, activity: e.target.value })}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.emoji} {c.name}
                          </option>
                        ))}
                      </select>
                      {form.activity === AUTRES && (
                        <input
                          className={`${inputCls} mt-2`}
                          placeholder="Précisez votre activité (ex. serrurier, vétérinaire…)"
                          value={form.customActivity}
                          onChange={(e) => setForm({ ...form, customActivity: e.target.value })}
                        />
                      )}
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-gray-700">Vous êtes…</label>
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
                            onClick={() => setForm({ ...form, entityType: val })}
                            className={`rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition ${
                              form.entityType === val
                                ? "border-client-500 bg-client-50 text-client-700"
                                : "border-gray-100 bg-white text-gray-500"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {form.entityType === "entreprise" && (
                      <div>
                        <label className="mb-1.5 block text-sm font-semibold text-gray-700">Raison sociale</label>
                        <input
                          className={inputCls}
                          placeholder="Nom de l&apos;entreprise"
                          value={form.companyName}
                          onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                        />
                      </div>
                    )}
                  </>
                )}

                {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                <div className="flex gap-3">
                  <button
                    onClick={() => setStep(1)}
                    className="rounded-2xl border border-gray-200 px-5 py-4 font-semibold text-gray-600"
                  >
                    Retour
                  </button>
                  <button
                    onClick={isGoogleCompletion ? submitGoogleCompletion : submitRegister}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95 disabled:opacity-60"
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
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-gray-600">
                  Pour votre sécurité, vérifions votre <strong>adresse email</strong> et votre{" "}
                  <strong>numéro de téléphone</strong>.
                </p>

                <div className="rounded-2xl border border-gray-100 bg-white p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-client-50 text-client-600">
                      <Mail size={18} />
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-gray-900">Email</p>
                      <p className="text-xs text-gray-400">{form.email || "votre email"}</p>
                    </div>
                    <button
                      onClick={() => sendCode("email")}
                      disabled={sending === "email"}
                      className={`rounded-xl px-3 py-2 text-xs font-bold ${
                        emailSent ? "bg-green-100 text-green-700" : "bg-client-600 text-white"
                      } disabled:opacity-60`}
                    >
                      {sending === "email" ? "Envoi…" : emailSent ? "Renvoyer" : "Envoyer le code"}
                    </button>
                  </div>
                  {emailSent && (
                    <input
                      className={`${inputCls} mt-3 text-center text-lg font-bold tracking-[0.5em]`}
                      placeholder="______"
                      maxLength={6}
                      value={emailCode}
                      onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))}
                    />
                  )}
                  {devCode.email && (
                    <p className="mt-2 rounded-lg bg-client-50 px-3 py-1.5 text-center text-xs font-bold text-client-700">
                      (Développement) Code email : {devCode.email}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-gray-100 bg-white p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-artisan-100 text-artisan-600">
                      <Phone size={18} />
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-gray-900">Téléphone</p>
                      <p className="text-xs text-gray-400">{form.phone || "votre numéro"}</p>
                    </div>
                    <button
                      onClick={() => sendCode("phone")}
                      disabled={sending === "phone"}
                      className={`rounded-xl px-3 py-2 text-xs font-bold ${
                        phoneSent ? "bg-green-100 text-green-700" : "bg-artisan-500 text-gray-900"
                      } disabled:opacity-60`}
                    >
                      {sending === "phone" ? "Envoi…" : phoneSent ? "Renvoyer" : "Envoyer le code"}
                    </button>
                  </div>
                  {phoneSent && (
                    <input
                      className={`${inputCls} mt-3 text-center text-lg font-bold tracking-[0.5em]`}
                      placeholder="______"
                      maxLength={6}
                      value={phoneCode}
                      onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, ""))}
                    />
                  )}
                  {devCode.phone && (
                    <p className="mt-2 rounded-lg bg-artisan-50 px-3 py-1.5 text-center text-xs font-bold text-artisan-600">
                      (Développement) Code SMS : {devCode.phone}
                    </p>
                  )}
                </div>

                {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                <button
                  onClick={submitVerify}
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95 disabled:opacity-60"
                >
                  {loading ? "Vérification…" : "Vérifier mon compte"} <CheckCircle2 size={18} />
                </button>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-green-50 p-4 text-center">
                  <CheckCircle2 size={36} className="mx-auto text-green-600" />
                  <p className="mt-2 font-bold text-green-800">Compte vérifié !</p>
                </div>
                <div className="rounded-2xl border border-gray-100 bg-white p-4">
                  <div className="flex items-start gap-3">
                    <ShieldCheck size={22} className="mt-0.5 shrink-0 text-green-600" />
                    <div className="text-sm leading-relaxed text-gray-600">
                      <p className="font-bold text-gray-900">Un dernier point : votre sécurité</p>
                      <p className="mt-1">
                        Consultez toujours les profils et les avis, échangez sur la messagerie ProxiJob et
                        signalez tout comportement abusif.
                      </p>
                      <Link href="/securite" className="mt-1 inline-block font-bold text-client-600 underline">
                        Lire la mise en garde complète
                      </Link>
                    </div>
                  </div>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm font-semibold text-gray-700">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-client-600"
                    />
                    J&apos;ai lu et j&apos;accepte les consignes de sécurité et d&apos;utilisation de ProxiJob.
                  </label>
                </div>
                <button
                  disabled={!accepted}
                  onClick={() => goHome(registeredSpaces)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95 disabled:opacity-40"
                >
                  Accéder à mon espace <ArrowRight size={18} />
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
