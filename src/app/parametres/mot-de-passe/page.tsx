"use client";

import { useEffect, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { SETTINGS_INPUT_CLS, SettingsPageHeader } from "@/components/settings/SettingsPageHeader";
import { api } from "@/lib/api-client";
import { triggerAccountEventNotif } from "@/lib/push-notifications";
import { validateEmail } from "@/lib/validation";
import { CheckCircle2, LockKeyhole } from "lucide-react";

export default function ParametresMotDePassePage() {
  return (
    <AppShell space="client" allowAnySpace title="Mot de passe">
      <ParametresMotDePasseView />
    </AppShell>
  );
}

function ParametresMotDePasseView() {
  const { me } = useSession();
  const [resetEmail, setResetEmail] = useState(() => me?.user.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (me?.user.email && !resetEmail) {
      setResetEmail(me.user.email);
    }
  }, [me?.user.email, resetEmail]);

  if (!me || me.emailVerificationRequired) return null;

  async function sendResetPassword() {
    if (busy) return;
    setError("");
    setSuccess("");
    const targetEmail = (resetEmail || me?.user.email || "").trim();
    const check = validateEmail(targetEmail);
    if (!check.ok) {
      setError("Saisissez une adresse e-mail valide pour recevoir le lien de réinitialisation.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ contact: check.value }),
      });
      setSuccess(`Un e-mail de réinitialisation de mot de passe a été envoyé à ${check.value}.`);
      void triggerAccountEventNotif("password_reset_requested");
    } catch (e) {
      setError((e as Error).message || "Impossible d'envoyer le lien de réinitialisation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SettingsPageHeader
        title="Mot de passe"
        subtitle="Recevez un lien sécurisé par e-mail pour définir un nouveau mot de passe."
        icon={LockKeyhole}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendResetPassword();
        }}
        className="soft-card space-y-4 p-5"
      >
        <div>
          <label htmlFor="param-reset-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
            Adresse e-mail de réinitialisation
          </label>
          <input
            id="param-reset-email"
            type="email"
            autoComplete="email"
            placeholder="nom@exemple.com"
            className={SETTINGS_INPUT_CLS}
            value={resetEmail}
            onChange={(e) => {
              setResetEmail(e.target.value);
              if (error) setError("");
              if (success) setSuccess("");
            }}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="flex items-start gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{success}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="pj-btn min-h-12 w-full rounded-2xl bg-client-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
        >
          {busy ? "Envoi du lien…" : "Envoyer le lien de réinitialisation"}
        </button>
      </form>
    </div>
  );
}
