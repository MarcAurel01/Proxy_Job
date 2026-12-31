"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ConfirmationResult } from "firebase/auth";
import { setToken, cacheMe, clearToken, clearCachedMe, captureUrlToken } from "@/lib/api-client";
import { Spinner } from "@/components/ui";
import {
  registerFirebase,
  loginFirebase,
  loginWithGoogleFirebase,
  completeGoogleProfileFirebase,
  resetPasswordFirebase,
  refreshEmailVerificationStatus,
  resendEmailVerification,
  startPhoneLoginOtpFirebase,
  confirmPhoneLoginOtpFirebase,
  startPhoneVerificationFirebase,
  confirmPhoneVerificationFirebase,
  logoutFirebase,
  getCurrentUserFirebase,
} from "@/lib/firebase-service";
import { validateContact, validatePassword, validatePhone } from "@/lib/validation";
import { AUTRES, CATEGORIES } from "@/lib/constants";
import type { Space } from "@/lib/types";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  LogIn,
  MailCheck,
  ShieldCheck,
  Smartphone,
  UserPlus,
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
    <Suspense
      fallback={
        <div role="status" aria-label="Chargement de la page de connexion" className="flex min-h-dvh items-center justify-center bg-[var(--surface-canvas)] p-6">
          <div className="pj-skeleton h-96 w-full max-w-md rounded-3xl" />
        </div>
      }
    >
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
  const [externalAuthKind, setExternalAuthKind] = useState<"google" | "phone" | null>(null);
  const [googleEmail, setGoogleEmail] = useState("");
  const [createdContact, setCreatedContact] = useState<{ kind: "email" | "phone"; value: string } | null>(null);
  const [requiresEmailCheck, setRequiresEmailCheck] = useState(false);
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [checkingVerifySession, setCheckingVerifySession] = useState(
    () => searchParams.get("verify") === "1"
  );

  // Connexion par code SMS OTP Firebase
  const [smsLoginOpen, setSmsLoginOpen] = useState(false);
  const [smsPhone, setSmsPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [smsConfirmation, setSmsConfirmation] = useState<ConfirmationResult | null>(null);
  const [smsSentTo, setSmsSentTo] = useState("");
  const [smsBusy, setSmsBusy] = useState(false);

  // Vérification SMS optionnelle à l'étape 3 (inscription téléphone)
  const [step3SmsChallenge, setStep3SmsChallenge] = useState<{ e164: string; verificationId: string } | null>(null);
  const [step3SmsCode, setStep3SmsCode] = useState("");
  const [step3SmsBusy, setStep3SmsBusy] = useState(false);
  const [step3PhoneVerified, setStep3PhoneVerified] = useState(false);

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
    const verifyParam = searchParams.get("verify") === "1";
    getCurrentUserFirebase()
      .then((me) => {
        if (me?.emailVerificationRequired) {
          setMode("signup");
          setIsGoogleCompletion(false);
          if (me.user.email) {
            setCreatedContact({ kind: "email", value: me.user.email });
            setRequiresEmailCheck(true);
            setEmailConfirmed(false);
          } else {
            setCreatedContact({ kind: "phone", value: me.user.phone || "" });
            setRequiresEmailCheck(false);
            setEmailConfirmed(false);
          }
          setRegisteredSpaces(me.spaces || ["client"]);
          setStep(3);
        } else if (me && (!me.spaces || me.spaces.length === 0)) {
          setIsGoogleCompletion(true);
          setExternalAuthKind(me.user.phone && !me.user.email ? "phone" : "google");
          setGoogleEmail(me.user.email || me.user.phone || "");
          setMode("signup");
          setStep(1);
          setForm((prev) => ({
            ...prev,
            name: me.user.name === "Membre ProxyJob" ? prev.name : me.user.name || prev.name,
            contact: me.user.phone || "",
          }));
        } else if (verifyParam && me && !me.emailVerificationRequired) {
          cacheMe(me);
          const home = me.spaces.includes("client") ? "/client" : "/artisan";
          router.replace(home);
        }
      })
      .catch(() => {})
      .finally(() => {
        setCheckingVerifySession(false);
      });
  }, [searchParams, router]);

  const checkEmailConfirmed = useCallback(async (silent = false) => {
    if (!silent) {
      setVerifyBusy(true);
      setVerifyError("");
      setVerifyMessage("");
    }
    try {
      const res = await refreshEmailVerificationStatus();
      if (res.verified) {
        setEmailConfirmed(true);
        setRequiresEmailCheck(false);
        setVerifyError("");
        setVerifyMessage("Adresse email confirmée ! Vous pouvez maintenant ouvrir votre espace.");
        const me = await getCurrentUserFirebase().catch(() => null);
        if (me && !me.emailVerificationRequired) {
          cacheMe(me);
          setRegisteredSpaces(me.spaces);
        }
      } else if (!silent) {
        setVerifyError(
          "Votre adresse email n'est pas encore confirmée. Ouvrez le lien reçu dans votre boîte mail (vérifiez vos spams) puis réessayez."
        );
      }
    } catch (e) {
      if (!silent) setVerifyError((e as Error).message);
    } finally {
      if (!silent) setVerifyBusy(false);
    }
  }, []);

  // Re-vérifie automatiquement dès que l'utilisateur revient sur l'onglet après avoir cliqué dans son mail
  useEffect(() => {
    if (step !== 3 || !requiresEmailCheck || emailConfirmed) return;
    const onReturn = () => {
      if (document.visibilityState === "visible") {
        void checkEmailConfirmed(true);
      }
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [step, requiresEmailCheck, emailConfirmed, checkEmailConfirmed]);

  const goHome = (spaces: Space[]) => {
    const home = spaces.includes("client") ? "/client" : "/artisan";
    router.replace(home);
  };

  async function submitRegister() {
    if (loading) return;
    setError("");
    if (form.name.trim().length < 2) {
      setError("Veuillez saisir votre nom complet (2 caractères minimum).");
      return;
    }
    const contactCheck = validateContact(form.contact);
    if (!contactCheck.ok) {
      setError(contactCheck.error);
      return;
    }
    const pwdCheck = validatePassword(form.password);
    if (!pwdCheck.ok) {
      setError(pwdCheck.error);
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
      if (!res.emailVerificationRequired) {
        cacheMe({
          user: res.user,
          spaces: res.spaces,
          artisanProfile: null,
          counts: { notifications: 0, messages: 0, favorites: 0 },
        });
      } else {
        clearCachedMe();
      }
      setCreatedContact({ kind: contactCheck.kind, value: contactCheck.value });
      setRegisteredSpaces(res.spaces);
      try {
        window.sessionStorage.setItem("pj_show_install_after_signup", "1");
        window.sessionStorage.removeItem("pj_pwa_dismissed_session");
      } catch {
        // Ignorer
      }
      setRequiresEmailCheck(Boolean(res.emailVerificationRequired && contactCheck.kind === "email"));
      setEmailConfirmed(!res.emailVerificationRequired);
      setStep3PhoneVerified(contactCheck.kind === "phone" && !res.emailVerificationRequired);
      setVerifyError(
        res.emailVerificationRequired && res.verificationEmailSent === false
          ? "Votre compte est créé, mais l'email de confirmation n'a pas pu être envoyé automatiquement. Cliquez sur « Renvoyer l'email » ci-dessous."
          : ""
      );
      setVerifyMessage("");
      setLoading(false);
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitGoogle() {
    if (googleLoading || loading) return;
    setError("");
    setGoogleLoading(true);
    try {
      const res = await loginWithGoogleFirebase();
      setToken(res.token);

      if (res.needsProfileCompletion || !res.spaces || res.spaces.length === 0) {
        setIsGoogleCompletion(true);
        setExternalAuthKind("google");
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
    if (loading) return;
    setError("");
    if (form.name.trim().length < 2) {
      setError("Veuillez saisir votre nom complet (2 caractères minimum).");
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
      try {
        window.sessionStorage.setItem("pj_show_install_after_signup", "1");
        window.sessionStorage.removeItem("pj_pwa_dismissed_session");
      } catch {
        // Ignorer
      }
      setLoading(false);
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function submitLogin() {
    if (loading) return;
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
      if (res.emailVerificationRequired) {
        clearCachedMe();
        setIsGoogleCompletion(false);
        setMode("signup");
        const isEmail = contactCheck.kind === "email" && Boolean(res.user.email);
        setCreatedContact({
          kind: isEmail ? "email" : "phone",
          value: isEmail ? res.user.email : res.user.phone || contactCheck.value,
        });
        setRegisteredSpaces(res.spaces);
        setRequiresEmailCheck(isEmail);
        setEmailConfirmed(false);
        setStep3PhoneVerified(false);
        setVerifyError("");
        setVerifyMessage("");
        setLoading(false);
        setStep(3);
        return;
      }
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

  async function sendSmsLoginCode() {
    if (smsBusy) return;
    setError("");
    setSmsBusy(true);
    try {
      const res = await startPhoneLoginOtpFirebase(smsPhone, "auth-sms-login-recaptcha");
      setSmsSentTo(res.e164);
      setSmsConfirmation(res.confirmation);
      setSmsCode("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSmsBusy(false);
    }
  }

  async function confirmSmsLoginCode() {
    if (!smsConfirmation || smsBusy) return;
    setError("");
    setSmsBusy(true);
    try {
      const res = await confirmPhoneLoginOtpFirebase(smsConfirmation, smsCode);
      setToken(res.token);
      if (res.needsProfileCompletion || !res.spaces || res.spaces.length === 0) {
        setIsGoogleCompletion(true);
        setExternalAuthKind("phone");
        setGoogleEmail(res.user.phone || smsSentTo);
        setMode("signup");
        setStep(1);
        setForm((prev) => ({
          ...prev,
          name: res.user.name === "Membre ProxyJob" ? prev.name : res.user.name || prev.name,
          contact: res.user.phone || smsSentTo,
        }));
        setSmsBusy(false);
        return;
      }
      cacheMe({
        user: res.user,
        spaces: res.spaces,
        artisanProfile: null,
        counts: { notifications: 0, messages: 0, favorites: 0 },
      });
      goHome(res.spaces);
    } catch (e) {
      setError((e as Error).message);
      setSmsBusy(false);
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
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100 sm:text-sm";

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6 sm:pt-6">
        <PageHeroHeader
          title={mode === "login" ? "Connexion" : "Inscription"}
          subtitle={
            mode === "login"
              ? "Accédez à vos espaces Client et Jobeur en toute sécurité"
              : "Créez votre compte ProxyJob en quelques secondes"
          }
          icon={mode === "login" ? LogIn : UserPlus}
          tone="client"
          backHref="/bienvenue"
          backLabel="Retour"
          right={
            <Link
              href="/bienvenue"
              className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 p-2 backdrop-blur-xs hover:bg-white/25"
              aria-label="Accueil ProxyJob"
            >
              <img
                src="/images/proxyjob-icon.webp"
                alt="ProxyJob"
                width={26}
                height={26}
                className="h-6 w-6 object-contain"
              />
            </Link>
          }
        />
      </div>

      <main id="main-content" className="animate-pj-fade mx-auto grid max-w-5xl grid-cols-1 items-start gap-8 px-4 py-6 pb-16 sm:px-6 lg:grid-cols-12 lg:py-8">
        {/* Panneau marque latéral desktop */}
        <aside className="soft-card-hover hidden p-7 lg:col-span-5 lg:block">
          <div className="flex items-center gap-3.5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-200/70">
              <img src="/images/proxyjob-square.webp" alt="ProxyJob" width={56} height={56} className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="font-display text-xl font-bold text-slate-900">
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
            <div className="pj-interactive flex items-center gap-3 rounded-2xl border border-client-100 bg-client-50/75 p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white shadow-xs">
                <Home size={18} />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">Espace Client (Bleu)</p>
                <p className="text-xs text-slate-600">Recherchez, comparez et publiez vos besoins</p>
              </div>
            </div>
            <div className="pj-interactive flex items-center gap-3 rounded-2xl border border-artisan-200 bg-artisan-50 p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950 shadow-xs">
                <Wrench size={18} />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">Espace Jobeur (Jaune)</p>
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
            {checkingVerifySession ? (
              <div className="py-10">
                <Spinner label="Vérification de votre session…" />
              </div>
            ) : (
              <>
            <div role="tablist" aria-label="Mode d'authentification" className="mb-6 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
              {(["signup", "login"] as Mode[]).map((m) => (
                <button
                  key={m}
                  id={`tab-${m}`}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  aria-controls={mode === m ? `panel-${m}` : undefined}
                  onClick={() => {
                    setMode(m);
                    setError("");
                    setForgotMessage("");
                    if (m !== "login") {
                      setSmsLoginOpen(false);
                      setSmsConfirmation(null);
                      setSmsCode("");
                    }
                    if (m === "signup" && isGoogleCompletion) setStep(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const nextMode: Mode = m === "signup" ? "login" : "signup";
                      setMode(nextMode);
                      setError("");
                      setForgotMessage("");
                      if (nextMode !== "login") {
                        setSmsLoginOpen(false);
                        setSmsConfirmation(null);
                        setSmsCode("");
                      }
                      window.requestAnimationFrame(() => {
                        document.getElementById(`tab-${nextMode}`)?.focus();
                      });
                    }
                  }}
                  className={`min-h-11 rounded-xl py-2.5 text-sm font-semibold transition ${
                    mode === m ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m === "signup" ? "Créer un compte" : "Me connecter"}
                </button>
              ))}
            </div>

            {mode === "login" ? (
              smsLoginOpen ? (
                <form
                  id="panel-login"
                  role="tabpanel"
                  aria-labelledby="tab-login"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (smsConfirmation) void confirmSmsLoginCode();
                    else void sendSmsLoginCode();
                  }}
                  noValidate
                  className="animate-pj-fade space-y-4"
                >
                  <div className="rounded-2xl border border-client-100 bg-client-50/70 p-3.5 text-xs text-slate-700">
                    <p className="font-semibold text-slate-900">Connexion rapide par SMS (OTP Firebase)</p>
                    <p className="mt-1">
                      Recevez un code à 6 chiffres par SMS. Pour valider un numéro sur un compte existant créé par mot de passe, utilisez plutôt{" "}
                      <span className="font-semibold">Mon compte &gt; Paramètres</span>.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="login-sms-phone" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Numéro de téléphone (format international)
                    </label>
                    <input
                      id="login-sms-phone"
                      type="tel"
                      maxLength={30}
                      autoComplete="tel"
                      disabled={Boolean(smsConfirmation) || smsBusy}
                      placeholder="+229 01 97 00 00 00"
                      className={inputCls}
                      value={smsPhone}
                      onChange={(e) => {
                        setSmsPhone(e.target.value);
                        if (error) setError("");
                      }}
                    />
                  </div>

                  {smsConfirmation && (
                    <div>
                      <label htmlFor="login-sms-code" className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Code à 6 chiffres envoyé à {smsSentTo}
                      </label>
                      <input
                        id="login-sms-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        className={`${inputCls} font-sans tabular-nums text-center text-lg tracking-[0.35em]`}
                        value={smsCode}
                        onChange={(e) => {
                          setSmsCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                          if (error) setError("");
                        }}
                      />
                    </div>
                  )}

                  {error && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                      {error}
                    </p>
                  )}

                  <div id="auth-sms-login-recaptcha" aria-hidden="true" />

                  <button
                    type="submit"
                    disabled={smsBusy || (smsConfirmation ? smsCode.length !== 6 : !smsPhone.trim())}
                    className="pj-btn min-h-12 w-full rounded-2xl bg-client-600 px-6 py-3.5 font-semibold text-white hover:bg-client-700 disabled:opacity-60"
                  >
                    {smsBusy
                      ? smsConfirmation
                        ? "Vérification…"
                        : "Envoi du SMS…"
                      : smsConfirmation
                        ? "Valider le code SMS"
                        : "Envoyer le code SMS"}
                  </button>

                  {smsConfirmation && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                      <button
                        type="button"
                        disabled={smsBusy}
                        onClick={() => void sendSmsLoginCode()}
                        className="min-h-11 text-client-600 hover:underline"
                      >
                        Renvoyer le code
                      </button>
                      <button
                        type="button"
                        disabled={smsBusy}
                        onClick={() => {
                          setSmsConfirmation(null);
                          setSmsCode("");
                          setError("");
                        }}
                        className="min-h-11 text-slate-600 hover:underline"
                      >
                        Changer de numéro
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setSmsLoginOpen(false);
                      setSmsConfirmation(null);
                      setSmsCode("");
                      setError("");
                    }}
                    className="pj-btn min-h-11 w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Revenir au mot de passe
                  </button>
                </form>
              ) : (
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
                  <label htmlFor="login-contact" className="mb-1.5 block text-sm font-semibold text-slate-700">
                    Email ou numéro de téléphone
                  </label>
                  <input
                    id="login-contact"
                    maxLength={160}
                    className={inputCls}
                    type="text"
                    autoComplete="username"
                    placeholder="vous@exemple.com ou +229 01 97 00 00 00"
                    value={login.contact}
                    onChange={(e) => {
                      setLogin({ ...login, contact: e.target.value });
                      if (error) setError("");
                      if (forgotMessage) setForgotMessage("");
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold text-slate-700">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      maxLength={128}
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
                      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:text-slate-800"
                    >
                      {showLoginPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={submitForgotPassword}
                  disabled={resetLoading || loading}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-client-600 hover:underline disabled:opacity-60"
                >
                  {resetLoading ? "Envoi du lien…" : "Mot de passe oublié ?"}
                </button>
                {error && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="pj-btn min-h-12 w-full rounded-2xl bg-client-600 px-6 py-3.5 font-semibold text-white hover:bg-client-700"
                >
                  {loading ? "Connexion…" : "Me connecter"} <ArrowRight size={18} />
                </button>

                <div className="my-4 flex items-center gap-3">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">ou</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={submitGoogle}
                  disabled={loading || googleLoading}
                  className="pj-btn min-h-12 w-full rounded-2xl border border-slate-200 bg-white px-6 py-3.5 font-semibold text-slate-700 hover:bg-slate-50"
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

                <button
                  type="button"
                  onClick={() => {
                    setSmsLoginOpen(true);
                    setError("");
                    setForgotMessage("");
                  }}
                  disabled={loading || googleLoading}
                  className="pj-btn min-h-12 w-full rounded-2xl border border-client-200 bg-client-50/70 px-6 py-3 text-sm font-semibold text-client-800 hover:bg-client-100/80"
                >
                  <Smartphone size={17} aria-hidden="true" />
                  <span>Connexion par code SMS (OTP)</span>
                </button>
              </form>
              )
            ) : (
              <div id="panel-signup" role="tabpanel" aria-labelledby="tab-signup" className="animate-pj-fade">
                <div aria-live="polite" className="mb-6 flex flex-col items-center gap-2">
                  <div className="flex items-center justify-center gap-1.5">
                    {[1, 2, 3].map((s) => (
                      <span
                        key={s}
                        className={`h-1.5 rounded-full transition-[width,background-color] ${s === step ? "w-7 bg-client-600" : "w-3 bg-slate-200"}`}
                      />
                    ))}
                  </div>
                  <p className="text-xs font-semibold text-slate-500">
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
                          className="pj-btn min-h-12 w-full rounded-2xl border border-slate-200 bg-white px-6 py-3.5 font-semibold text-slate-700 hover:bg-slate-50"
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
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">ou avec email / téléphone</span>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>
                      </>
                    )}

                    {isGoogleCompletion && (
                      <div className="rounded-2xl border border-client-100 bg-client-50/70 p-4">
                        <p className="text-xs font-semibold text-client-800">
                          {externalAuthKind === "phone" ? (
                            <>
                              Numéro vérifié par SMS : <strong>{googleEmail}</strong>
                            </>
                          ) : (
                            <>
                              Compte Google authentifié : <strong>{googleEmail}</strong>
                            </>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-client-600">
                          Choisissez comment vous souhaitez utiliser ProxyJob pour finaliser votre inscription.
                        </p>
                      </div>
                    )}

                    <div className="space-y-3">
                      <p className="text-sm font-semibold text-slate-700">Comment souhaitez-vous utiliser ProxyJob ?</p>
                      {ROLE_CARDS.map((c) => (
                        <button
                          key={c.role}
                          type="button"
                          aria-pressed={role === c.role}
                          onClick={() => setRole(c.role)}
                          className={`pj-interactive flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left ${
                            role === c.role
                              ? `${c.style} border-transparent ring-2 ${c.ringStyle}`
                              : "border-slate-100 bg-slate-50/60 hover:bg-white"
                          }`}
                        >
                          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-xs ${c.iconStyle}`}>
                            <c.icon size={22} />
                          </span>
                          <span>
                            <span className="block font-semibold text-slate-900">{c.title}</span>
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
                        className="pj-btn mt-2 min-h-12 w-full rounded-2xl bg-client-600 px-6 py-3.5 font-semibold text-white hover:bg-client-700"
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
                          <p className="text-xs font-semibold text-emerald-900">
                            {externalAuthKind === "phone" ? "Vérification SMS réussie" : "Authentification Google réussie"}
                          </p>
                          <p className="mt-1 text-xs text-emerald-700">
                            {externalAuthKind === "phone"
                              ? "Complétez votre nom pour finaliser la création de votre compte ProxyJob."
                              : "Complétez votre nom et, si vous le souhaitez, ajoutez votre numéro de téléphone (facultatif) pour finaliser votre inscription."}
                          </p>
                        </div>
                      </div>
                    )}

                    <div>
                      <label htmlFor="signup-name" className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Nom complet
                      </label>
                      <input
                        id="signup-name"
                        maxLength={100}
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
                    {externalAuthKind === "phone" ? (
                      <div>
                        <span className="mb-1.5 block text-sm font-semibold text-slate-700">Numéro vérifié par SMS</span>
                        <div className="flex min-h-11 items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-sm font-semibold text-emerald-900">
                          <span>{form.contact || googleEmail}</span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            <CheckCircle2 size={12} aria-hidden="true" /> Vérifié
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="signup-contact" className="mb-1.5 block text-sm font-semibold text-slate-700">
                          {isGoogleCompletion
                            ? "Numéro de téléphone (facultatif)"
                            : "Email ou numéro de téléphone"}
                        </label>
                        <input
                          id="signup-contact"
                          maxLength={160}
                          className={inputCls}
                          type={isGoogleCompletion ? "tel" : "text"}
                          autoComplete={isGoogleCompletion ? "tel" : "username"}
                          placeholder={isGoogleCompletion ? "+229 01 97 00 00 00 (facultatif)" : "vous@exemple.com ou +229 01 97 00 00 00"}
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
                    )}

                    {!isGoogleCompletion && (
                      <div>
                        <label htmlFor="signup-password" className="mb-1.5 block text-sm font-semibold text-slate-700">
                          Mot de passe
                        </label>
                        <div className="relative">
                          <input
                            id="signup-password"
                            maxLength={128}
                            className={`${inputCls} pr-12`}
                            type={showSignupPwd ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="8 caractères minimum"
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
                            className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:text-slate-800"
                          >
                            {showSignupPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                        <p
                          className={`mt-1 text-xs font-medium ${
                            form.password.length >= 8 ? "text-emerald-700" : "text-slate-500"
                          }`}
                        >
                          {form.password.length >= 8
                            ? "Longueur valide (8 caractères minimum atteints)."
                            : `${form.password.length}/8 caractères minimum.`}
                        </p>
                      </div>
                    )}

                    {role !== "client" && (
                      <>
                        <div>
                          <label htmlFor="signup-activity" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
                              maxLength={80}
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
                          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Vous êtes…</span>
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
                                className={`min-h-11 rounded-2xl border-2 px-4 py-2.5 text-sm font-semibold transition ${
                                  form.entityType === val
                                    ? "border-artisan-500 bg-artisan-50 text-slate-900"
                                    : "border-slate-100 bg-slate-50/70 text-slate-600 hover:bg-white"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        {form.entityType === "entreprise" && (
                          <div>
                            <label htmlFor="signup-company" className="mb-1.5 block text-sm font-semibold text-slate-700">
                              Raison sociale
                            </label>
                            <input
                              id="signup-company"
                              maxLength={120}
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
                      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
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
                        className="pj-btn min-h-12 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Retour
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="pj-btn min-h-12 flex-1 rounded-2xl bg-client-600 px-6 py-3.5 font-semibold text-white hover:bg-client-700"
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
                    <div
                      className={`rounded-2xl border p-5 text-center ${
                        !isGoogleCompletion &&
                        ((requiresEmailCheck && !emailConfirmed) ||
                          (createdContact?.kind === "phone" && !step3PhoneVerified && !emailConfirmed))
                          ? "border-artisan-300 bg-artisan-50"
                          : "border-emerald-200 bg-emerald-50"
                      }`}
                    >
                      {!isGoogleCompletion &&
                      ((requiresEmailCheck && !emailConfirmed) ||
                        (createdContact?.kind === "phone" && !step3PhoneVerified && !emailConfirmed)) ? (
                        <MailCheck size={38} className="mx-auto text-amber-700" />
                      ) : (
                        <CheckCircle2 size={38} className="mx-auto text-emerald-600" />
                      )}
                      <p
                        className={`mt-2 text-base font-semibold ${
                          !isGoogleCompletion &&
                          ((requiresEmailCheck && !emailConfirmed) ||
                            (createdContact?.kind === "phone" && !step3PhoneVerified && !emailConfirmed))
                            ? "text-slate-900"
                            : "text-emerald-900"
                        }`}
                      >
                        {!isGoogleCompletion && requiresEmailCheck && !emailConfirmed
                          ? "Confirmez votre email pour continuer"
                          : !isGoogleCompletion && createdContact?.kind === "phone" && !step3PhoneVerified && !emailConfirmed
                            ? "Vérifiez votre numéro par SMS"
                            : "Compte prêt !"}
                      </p>
                      {isGoogleCompletion && createdContact?.kind === "email" && (
                        <p className="mt-1 text-xs text-emerald-800">
                          Votre compte Google <strong>{createdContact.value}</strong> est vérifié et prêt à être utilisé.
                        </p>
                      )}
                      {isGoogleCompletion && externalAuthKind === "phone" && (
                        <p className="mt-1 text-xs text-emerald-800">
                          Votre numéro <strong>{createdContact?.value}</strong> est vérifié par SMS et prêt à être utilisé.
                        </p>
                      )}
                      {!isGoogleCompletion && createdContact?.kind === "email" && (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                          {emailConfirmed ? (
                            <>
                              Votre adresse <strong>{createdContact.value}</strong> est bien confirmée.
                            </>
                          ) : (
                            <>
                              Un lien de confirmation a été envoyé à <strong>{createdContact.value}</strong>. Cliquez sur ce lien dans votre boîte mail avant d&apos;accéder à votre compte.
                            </>
                          )}
                        </p>
                      )}
                      {!isGoogleCompletion && createdContact?.kind === "phone" && (
                        <div className="mt-2 space-y-2.5">
                          <p className="text-xs text-slate-600">
                            Numéro enregistré : <strong>{createdContact.value}</strong>
                            {step3PhoneVerified && (
                              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                <CheckCircle2 size={11} aria-hidden="true" /> Vérifié par SMS
                              </span>
                            )}
                          </p>
                          {!step3PhoneVerified && (
                            <div className="rounded-xl border border-amber-200 bg-white/95 p-3 text-left">
                              <p className="text-xs font-semibold text-slate-900">
                                Vérification SMS requise pour activer l&apos;accès :
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-600">
                                Confirmez ce numéro par code SMS (OTP) ou utilisez plutôt une adresse email.
                              </p>
                              {!step3SmsChallenge ? (
                                <button
                                  type="button"
                                  disabled={step3SmsBusy}
                                  onClick={async () => {
                                    setVerifyError("");
                                    setVerifyMessage("");
                                    setStep3SmsBusy(true);
                                    try {
                                      const res = await startPhoneVerificationFirebase(
                                        createdContact.value,
                                        "auth-step3-phone-recaptcha"
                                      );
                                      setStep3SmsChallenge(res);
                                      setStep3SmsCode("");
                                      setVerifyMessage(`Code SMS envoyé à ${res.e164}.`);
                                    } catch (e) {
                                      setVerifyError((e as Error).message);
                                    } finally {
                                      setStep3SmsBusy(false);
                                    }
                                  }}
                                  className="pj-btn mt-2 min-h-11 w-full rounded-xl border border-client-200 bg-client-50 px-3.5 py-2 text-xs font-semibold text-client-800 hover:bg-client-100 disabled:opacity-60"
                                >
                                  <Smartphone size={14} aria-hidden="true" />
                                  {step3SmsBusy ? "Envoi du code SMS…" : "Vérifier par code SMS (OTP)"}
                                </button>
                              ) : (
                                <div className="mt-2 space-y-2">
                                  <input
                                    type="text"
                                    aria-label="Code SMS à 6 chiffres"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    placeholder="Code à 6 chiffres"
                                    className={`${inputCls} font-sans tabular-nums text-center text-base tracking-[0.3em]`}
                                    value={step3SmsCode}
                                    onChange={(e) => {
                                      setStep3SmsCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                                      if (verifyError) setVerifyError("");
                                    }}
                                  />
                                  <button
                                    type="button"
                                    disabled={step3SmsBusy || step3SmsCode.length !== 6}
                                    onClick={async () => {
                                      setVerifyError("");
                                      setVerifyMessage("");
                                      setStep3SmsBusy(true);
                                      try {
                                        await confirmPhoneVerificationFirebase(
                                          step3SmsChallenge.verificationId,
                                          step3SmsCode,
                                          step3SmsChallenge.e164
                                        );
                                        setStep3PhoneVerified(true);
                                        setEmailConfirmed(true);
                                        setStep3SmsChallenge(null);
                                        setVerifyMessage("Numéro vérifié par SMS avec succès !");
                                        const fresh = await getCurrentUserFirebase().catch(() => null);
                                        if (fresh && !fresh.emailVerificationRequired) {
                                          cacheMe(fresh);
                                          setRegisteredSpaces(fresh.spaces);
                                        }
                                      } catch (e) {
                                        setVerifyError((e as Error).message);
                                      } finally {
                                        setStep3SmsBusy(false);
                                      }
                                    }}
                                    className="pj-btn min-h-11 w-full rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                                  >
                                    {step3SmsBusy ? "Validation…" : "Confirmer le code SMS"}
                                  </button>
                                </div>
                              )}
                              <div id="auth-step3-phone-recaptcha" aria-hidden="true" />
                              <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await logoutFirebase().catch(() => {});
                                    clearToken();
                                    clearCachedMe();
                                    setStep3SmsChallenge(null);
                                    setStep3PhoneVerified(false);
                                    setStep3SmsCode("");
                                    setStep(2);
                                    router.replace("/auth?mode=signup");
                                  }}
                                  className="pj-interactive min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  Utiliser plutôt un email
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {requiresEmailCheck && !emailConfirmed && (
                        <div className="mt-4 space-y-2">
                          <button
                            type="button"
                            onClick={() => checkEmailConfirmed(false)}
                            disabled={verifyBusy}
                            className="pj-btn min-h-11 w-full rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            {verifyBusy ? "Vérification…" : "J'ai confirmé mon email"}
                          </button>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                setVerifyError("");
                                setVerifyMessage("");
                                setResendBusy(true);
                                try {
                                  await resendEmailVerification();
                                  setVerifyMessage("Nouvel email de confirmation envoyé ! Vérifiez aussi vos spams.");
                                } catch (e) {
                                  setVerifyError((e as Error).message);
                                } finally {
                                  setResendBusy(false);
                                }
                              }}
                              disabled={resendBusy}
                              className="pj-interactive min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {resendBusy ? "Envoi…" : "Renvoyer l'email"}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await logoutFirebase().catch(() => {});
                                clearToken();
                                clearCachedMe();
                                setRequiresEmailCheck(false);
                                setEmailConfirmed(false);
                                setStep(2);
                                router.replace("/auth?mode=signup");
                              }}
                              className="pj-interactive min-h-11 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white/70 hover:text-slate-900"
                            >
                              Changer d&apos;adresse
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await logoutFirebase().catch(() => {});
                                clearToken();
                                clearCachedMe();
                                setRequiresEmailCheck(false);
                                setEmailConfirmed(false);
                                setIsGoogleCompletion(false);
                                setExternalAuthKind(null);
                                setStep3SmsChallenge(null);
                                setStep3PhoneVerified(false);
                                setStep3SmsCode("");
                                setStep(1);
                                setMode("login");
                                router.replace("/auth?mode=login");
                              }}
                              className="pj-interactive min-h-11 rounded-xl px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100/70"
                            >
                              Déconnexion
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {verifyError && (
                      <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                        {verifyError}
                      </p>
                    )}
                    {verifyMessage && (
                      <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                        {verifyMessage}
                      </p>
                    )}

                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                      <div className="flex items-start gap-3">
                        <ShieldCheck size={22} className="mt-0.5 shrink-0 text-emerald-600" />
                        <div className="text-sm leading-relaxed text-slate-600">
                          <p className="font-semibold text-slate-900">Un dernier point : votre sécurité</p>
                          <p className="mt-1">
                            Consultez toujours les profils et les avis, échangez sur la messagerie ProxyJob et signalez
                            tout comportement abusif.
                          </p>
                          <Link
                            href="/securite"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-block font-semibold text-client-600 underline"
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
                      disabled={
                        !accepted ||
                        (!isGoogleCompletion &&
                          ((requiresEmailCheck && !emailConfirmed) ||
                            (createdContact?.kind === "phone" && !step3PhoneVerified && !emailConfirmed)))
                      }
                      onClick={async () => {
                        const fresh = await getCurrentUserFirebase().catch(() => null);
                        if (fresh && fresh.emailVerificationRequired) {
                          setEmailConfirmed(false);
                          if (createdContact?.kind === "phone") {
                            setStep3PhoneVerified(false);
                            setVerifyError("Veuillez d'abord vérifier votre numéro par SMS ou utiliser un email.");
                          } else {
                            setRequiresEmailCheck(true);
                            setVerifyError("Veuillez d'abord confirmer votre adresse email via le lien reçu.");
                          }
                          return;
                        }
                        if (fresh) cacheMe(fresh);
                        goHome(fresh?.spaces ?? registeredSpaces);
                      }}
                      className="pj-btn min-h-12 w-full rounded-2xl bg-client-600 px-6 py-3.5 font-semibold text-white hover:bg-client-700 disabled:opacity-40"
                    >
                      Accéder à mon espace <ArrowRight size={18} />
                    </button>
                  </div>
                )}
              </div>
            )}
            </>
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
