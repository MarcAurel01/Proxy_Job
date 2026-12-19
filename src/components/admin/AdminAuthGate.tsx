"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import {
  AdminApiClientError,
  adminFetch,
  clearAdminMfaSessionToken,
  setAdminMfaSessionToken,
  type AdminSessionProfile,
} from "@/lib/admin-client";

interface AdminAuthGateProps {
  onVerified: (profile: AdminSessionProfile, helpers: { triggerReauth: () => Promise<void>; logout: () => Promise<void> }) => void;
  children?: (profile: AdminSessionProfile, helpers: { triggerReauth: () => Promise<void>; logout: () => Promise<void> }) => React.ReactNode;
}

type GateStage =
  | "checking"
  | "login"
  | "mfa_enroll_start"
  | "mfa_enroll_recovery"
  | "mfa_challenge"
  | "reauth"
  | "backend_unavailable"
  | "denied"
  | "ready";

export function AdminAuthGate({ onVerified, children }: AdminAuthGateProps) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(auth.currentUser);
  const [stage, setStage] = useState<GateStage>("checking");
  const [profile, setProfile] = useState<AdminSessionProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Login & reauth form (aucune inscription publique autorisée)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reauthPassword, setReauthPassword] = useState("");

  // MFA enroll & verify state
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [useRecoveryMode, setUseRecoveryMode] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [reauthModalOpen, setReauthModalOpen] = useState(false);

  const checkAdminSession = useCallback(async (user: User | null) => {
    if (!user) {
      clearAdminMfaSessionToken();
      setManualSecret(null);
      setQrDataUrl(null);
      setRecoveryCodes([]);
      setReauthModalOpen(false);
      setProfile(null);
      setStage("login");
      return;
    }

    setError(null);
    try {
      const res = await adminFetch<{ ok: true; admin: AdminSessionProfile }>(
        "/api/admin/session",
        { forceRefreshIdToken: true }
      );
      setManualSecret(null);
      setQrDataUrl(null);
      setRecoveryCodes([]);
      setReauthModalOpen(false);
      setProfile(res.admin);
      setStage("ready");
    } catch (err) {
      if (err instanceof AdminApiClientError) {
        if (err.code === "MFA_NOT_ENROLLED") {
          setStage("mfa_enroll_start");
          try {
            const started = await adminFetch<{
              ok: true;
              otpauthUri: string;
              secretBase32: string;
            }>("/api/admin/mfa/enroll", {
              method: "POST",
              body: JSON.stringify({ action: "start" }),
            });
            setManualSecret(started.secretBase32);
            const dataUrl = await QRCode.toDataURL(started.otpauthUri, {
              width: 200,
              margin: 2,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
            setQrDataUrl(dataUrl);
          } catch (enrollErr) {
            if (
              enrollErr instanceof AdminApiClientError &&
              (enrollErr.code === "REAUTH_REQUIRED" || enrollErr.code === "SESSION_EXPIRED")
            ) {
              setStage("reauth");
              setError(enrollErr.message);
            } else if (
              enrollErr instanceof AdminApiClientError &&
              (enrollErr.code === "BACKEND_UNAVAILABLE" || enrollErr.code === "NETWORK_ERROR")
            ) {
              setStage("backend_unavailable");
              setError(null);
            } else {
              setError(
                enrollErr instanceof Error
                  ? enrollErr.message
                  : "Impossible d'initialiser la configuration MFA."
              );
            }
          }
          return;
        }
        if (err.code === "MFA_REQUIRED" || err.code === "MFA_SESSION_INVALID") {
          setStage("mfa_challenge");
          return;
        }
        if (err.code === "REAUTH_REQUIRED" || err.code === "SESSION_EXPIRED") {
          setStage("reauth");
          setError(err.message);
          return;
        }
        if (err.code === "BACKEND_UNAVAILABLE" || err.code === "NETWORK_ERROR") {
          setError(null);
          setStage("backend_unavailable");
          return;
        }
        setError(err.message);
        setStage("denied");
        return;
      }
      setError("Vérification de session impossible.");
      setStage("denied");
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void checkAdminSession(user);
    });
    return () => unsub();
  }, [checkAdminSession]);

  const logout = useCallback(async () => {
    setBusy(true);
    try {
      if (auth.currentUser) {
        await adminFetch("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
      }
      clearAdminMfaSessionToken();
      setReauthPassword("");
      setPassword("");
      await signOut(auth);
      setProfile(null);
      setStage("login");
    } finally {
      setBusy(false);
    }
  }, []);

  const triggerReauth = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) {
      setStage("login");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const hasGoogle = user.providerData.some((p) => p.providerId === "google.com");
      if (hasGoogle) {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      } else if (stage === "ready" && profile) {
        setReauthModalOpen(true);
        return;
      } else {
        setStage("reauth");
        return;
      }
      await checkAdminSession(auth.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Réauthentification annulée ou échouée.");
    } finally {
      setBusy(false);
    }
  }, [checkAdminSession, stage, profile]);

  useEffect(() => {
    if (stage === "ready" && profile) {
      onVerified(profile, { triggerReauth, logout });
    }
  }, [stage, profile, onVerified, triggerReauth, logout]);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Saisissez votre e-mail et votre mot de passe administrateur.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Identifiants invalides.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReauth(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !user.email) {
      setStage("login");
      return;
    }
    if (!reauthPassword) {
      setError("Saisissez votre mot de passe pour confirmer votre identité.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cred = EmailAuthProvider.credential(user.email, reauthPassword);
      await reauthenticateWithCredential(user, cred);
      setReauthPassword("");
      await checkAdminSession(auth.currentUser);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Mot de passe incorrect ou réauthentification impossible."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setBusy(true);
    setError(null);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion Google annulée.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmMfaEnroll(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = totpCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleaned)) {
      setError("Le code TOTP doit comporter exactement 6 chiffres.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adminFetch<{
        ok: true;
        recoveryCodes: string[];
        mfaSessionToken: string;
        expiresAtSec: number;
      }>("/api/admin/mfa/enroll", {
        method: "POST",
        body: JSON.stringify({ action: "confirm", totpCode: cleaned }),
      });
      setAdminMfaSessionToken(res.mfaSessionToken, res.expiresAtSec);
      setRecoveryCodes(res.recoveryCodes);
      setTotpCode("");
      setStage("mfa_enroll_recovery");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation MFA impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyMfaChallenge(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = useRecoveryMode
        ? { recoveryCode: recoveryCode.trim() }
        : { totpCode: totpCode.replace(/\s+/g, "") };
      const res = await adminFetch<{
        ok: true;
        mfaSessionToken: string;
        expiresAtSec: number;
      }>("/api/admin/mfa/verify", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAdminMfaSessionToken(res.mfaSessionToken, res.expiresAtSec);
      setTotpCode("");
      setRecoveryCode("");
      await checkAdminSession(auth.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Code MFA invalide.");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "ready" && profile && children) {
    return (
      <>
        {children(profile, { triggerReauth, logout })}
        {reauthModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Réauthentification administrateur requise"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          >
            <div className="soft-card w-full max-w-md space-y-4 p-6">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Confirmation d&apos;identité requise
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Cette action sensible requiert une réauthentification récente pour continuer sans perdre votre travail.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReauthModalOpen(false);
                    setReauthPassword("");
                    setError(null);
                  }}
                  aria-label="Annuler la réauthentification"
                  className="min-h-11 min-w-11 rounded-xl p-2 text-slate-500 hover:bg-slate-100"
                >
                  ×
                </button>
              </div>
              {error && (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </p>
              )}
              <form onSubmit={handlePasswordReauth} className="space-y-3">
                <div>
                  <label htmlFor="admin-modal-reauth-pass" className="block text-xs font-semibold text-slate-700">
                    Mot de passe ({firebaseUser?.email})
                  </label>
                  <input
                    id="admin-modal-reauth-pass"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReauthModalOpen(false);
                      setReauthPassword("");
                    }}
                    className="pj-btn min-h-11 flex-1 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="pj-btn min-h-11 flex-1 rounded-2xl bg-client-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    {busy ? "Vérification..." : "Confirmer"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <main
      id="main-content"
      className="flex min-h-dvh items-center justify-center bg-[var(--surface-canvas)] px-4 py-10"
    >
      <div className="soft-card w-full max-w-md space-y-5 p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-client-600 text-white shadow-sm">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                ProxyJob Admin
              </h1>
              <p className="text-xs font-medium text-slate-500">
                Accès sécurisé réservé à l&apos;équipe autorisée
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Site
          </Link>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold text-rose-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {stage === "checking" && (
          <div role="status" aria-label="Vérification des privilèges" className="space-y-3 py-4">
            <div className="pj-skeleton h-12 rounded-2xl" />
            <div className="pj-skeleton h-12 rounded-2xl" />
            <p className="text-center text-xs font-semibold text-slate-500">
              Vérification des privilèges et de la session...
            </p>
          </div>
        )}

        {stage === "login" && (
          <div className="space-y-4">
            <p className="rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600">
              Aucune inscription administrateur n&apos;est publique. Connectez-vous avec un compte préalablement autorisé.
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleLogin}
              className="pj-btn w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Continuer avec Google Admin
            </button>

            <div className="relative py-1 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span className="bg-white px-2">ou par e-mail</span>
            </div>

            <form onSubmit={handleEmailLogin} className="space-y-3">
              <div>
                <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-700">
                  Adresse e-mail
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-700">
                  Mot de passe
                </label>
                <input
                  id="admin-pass"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="pj-btn w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Se connecter à ProxyJob Admin
              </button>
            </form>
          </div>
        )}

        {stage === "reauth" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <p>
                Une réauthentification récente (&lt; 5 min) est requise pour sécuriser cette session administrative.
              </p>
              {firebaseUser?.email && (
                <p className="mt-1 font-semibold">
                  Compte connecté : {firebaseUser.email}
                </p>
              )}
            </div>

            {firebaseUser?.providerData.some((p) => p.providerId === "google.com") && (
              <button
                type="button"
                disabled={busy}
                onClick={triggerReauth}
                className="pj-btn w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Confirmer mon identité avec Google
              </button>
            )}

            {(firebaseUser?.providerData.some((p) => p.providerId === "password") ||
              !firebaseUser?.providerData.some((p) => p.providerId === "google.com")) && (
              <form onSubmit={handlePasswordReauth} className="space-y-3">
                <div>
                  <label htmlFor="admin-reauth-pass" className="block text-xs font-semibold text-slate-700">
                    Confirmer votre mot de passe
                  </label>
                  <input
                    id="admin-reauth-pass"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={reauthPassword}
                    onChange={(e) => setReauthPassword(e.target.value)}
                    placeholder="Mot de passe du compte administrateur"
                    className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="pj-btn w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Confirmer mon mot de passe
                </button>
              </form>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={logout}
              className="w-full rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Se déconnecter / Changer de compte
            </button>
          </div>
        )}

        {stage === "mfa_enroll_start" && (
          <form onSubmit={handleConfirmMfaEnroll} className="space-y-4">
            <div className="rounded-2xl border border-client-200 bg-client-50/70 p-3.5 text-xs text-client-900">
              <strong>Configuration MFA obligatoire :</strong> scannez ce QR Code dans{" "}
              <em>Google Authenticator</em>, <em>Authy</em> ou <em>1Password</em> puis saisissez le code à 6 chiffres.
            </div>

            {qrDataUrl ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <Image
                  src={qrDataUrl}
                  width={200}
                  height={200}
                  unoptimized
                  alt="QR code d'activation TOTP ProxyJob Admin"
                  className="rounded-xl"
                />
                {manualSecret && (
                  <div className="flex w-full items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                    <code className="truncate font-sans tabular-nums text-[11px] font-semibold text-slate-700">
                      {manualSecret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(manualSecret);
                        setCopiedSecret(true);
                        setTimeout(() => setCopiedSecret(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedSecret ? "Copié" : "Clé"}
                    </button>
                  </div>
                )}
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center">
                <p className="text-xs font-semibold text-amber-900">
                  Le QR code MFA n&apos;a pas encore pu être généré.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void checkAdminSession(auth.currentUser)}
                  className="pj-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Réessayer
                </button>
              </div>
            ) : (
              <div className="flex h-44 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50">
                <Loader2 className="h-6 w-6 animate-spin text-client-600" />
              </div>
            )}

            <div>
              <label htmlFor="enroll-totp" className="block text-xs font-semibold text-slate-700">
                Code à 6 chiffres de confirmation
              </label>
              <input
                id="enroll-totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-sans tabular-nums text-lg font-semibold tracking-[0.35em]"
              />
            </div>

            <button
              type="submit"
              disabled={busy || !qrDataUrl}
              className="pj-btn w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Activer la MFA et continuer
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={logout}
              className="w-full rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Se déconnecter / Changer de compte
            </button>
          </form>
        )}

        {stage === "mfa_enroll_recovery" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                <strong>MFA activée !</strong> Enregistrez ces 8 codes de secours à usage unique dans un endroit sûr. Ils ne seront plus jamais affichés.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 font-sans tabular-nums text-xs font-semibold text-slate-800">
              {recoveryCodes.map((c) => (
                <div key={c} className="rounded-lg bg-white px-2.5 py-1.5 text-center ring-1 ring-slate-200">
                  {c}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(recoveryCodes.join("\n"))}
                className="pj-btn flex-1 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
              >
                <Copy className="h-3.5 w-3.5" />
                Copier les codes
              </button>
              <button
                type="button"
                onClick={() => void checkAdminSession(auth.currentUser)}
                className="pj-btn flex-1 rounded-2xl bg-client-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-client-700"
              >
                Accéder au back-office
              </button>
            </div>
          </div>
        )}

        {stage === "mfa_challenge" && (
          <form onSubmit={handleVerifyMfaChallenge} className="space-y-4">
            <div className="flex items-center gap-2 rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700">
              <KeyRound className="h-4 w-4 text-client-600" />
              <span>
                Compte vérifié : <strong>{firebaseUser?.email}</strong>
              </span>
            </div>

            {!useRecoveryMode ? (
              <div>
                <label htmlFor="verify-totp" className="block text-xs font-semibold text-slate-700">
                  Code TOTP Authenticator (6 chiffres)
                </label>
                <input
                  id="verify-totp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-sans tabular-nums text-lg font-semibold tracking-[0.35em]"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="verify-rec" className="block text-xs font-semibold text-slate-700">
                  Code de récupération à usage unique
                </label>
                <input
                  id="verify-rec"
                  type="text"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="XXXXX-XXXXX"
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-sans tabular-nums text-sm font-semibold uppercase"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="pj-btn w-full rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white hover:bg-client-700"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Déverrouiller ProxyJob Admin
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setUseRecoveryMode((prev) => !prev);
                  setError(null);
                }}
                className="font-semibold text-client-600 hover:underline"
              >
                {useRecoveryMode ? "Utiliser le code Authenticator" : "Utiliser un code de secours"}
              </button>
              <button
                type="button"
                onClick={logout}
                className="font-semibold text-slate-500 hover:text-slate-800"
              >
                Déconnexion
              </button>
            </div>
          </form>
        )}

        {stage === "backend_unavailable" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center">
              <AlertTriangle className="mx-auto h-7 w-7 text-amber-600" aria-hidden="true" />
              <h2 className="mt-2 font-display text-base font-bold text-slate-900">
                Serveur API Admin requis
              </h2>
              <p className="mt-1 text-xs text-slate-700">
                Authentification Firebase réussie pour{" "}
                <strong>{firebaseUser?.email ?? "votre compte"}</strong>.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Ce domaine Firebase Hosting sert uniquement les fichiers statiques. Sans forfait Blaze,
                les routes sécurisées <code className="rounded bg-amber-100 px-1 py-0.5">/api/admin/*</code> doivent
                être hébergées sur un serveur Next.js (ex. Vercel) puis reliées via{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5">NEXT_PUBLIC_ADMIN_API_BASE_URL</code>.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => void checkAdminSession(auth.currentUser)}
                className="pj-btn flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Réessayer
              </button>
              <button
                type="button"
                onClick={logout}
                className="pj-btn flex-1 rounded-2xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white"
              >
                Se déconnecter
              </button>
            </div>
          </div>
        )}

        {stage === "denied" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
              <Lock className="mx-auto h-7 w-7 text-rose-600" aria-hidden="true" />
              <h2 className="mt-2 font-display text-base font-bold text-slate-900">
                Accès refusé
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Connecté en tant que <strong>{firebaseUser?.email ?? "inconnu"}</strong>.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void checkAdminSession(auth.currentUser)}
                className="pj-btn flex-1 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
              >
                Réessayer
              </button>
              <button
                type="button"
                onClick={logout}
                className="pj-btn flex-1 rounded-2xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white"
              >
                Se déconnecter
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
