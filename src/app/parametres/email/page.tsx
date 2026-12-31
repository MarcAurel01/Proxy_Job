"use client";

import { useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { SETTINGS_INPUT_CLS, SettingsPageHeader } from "@/components/settings/SettingsPageHeader";
import { api } from "@/lib/api-client";
import { triggerAccountEventNotif } from "@/lib/push-notifications";
import { validateEmail } from "@/lib/validation";
import { CheckCircle2, Mail } from "lucide-react";

export default function ParametresEmailPage() {
  return (
    <AppShell space="client" allowAnySpace title="Adresse e-mail">
      <ParametresEmailView />
    </AppShell>
  );
}

function ParametresEmailView() {
  const { me, refresh } = useSession();
  const [emailInput, setEmailInput] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!me || me.emailVerificationRequired) return null;

  async function saveEmail() {
    if (busy) return;
    setError("");
    setSuccess("");
    const check = validateEmail(emailInput);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setBusy(true);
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
      setSuccess(
        res.status === "verification_sent"
          ? `Un lien de confirmation vient d'être envoyé à ${res.email}. Cliquez dessus pour finaliser le changement d'adresse.`
          : `Adresse email mise à jour : ${res.email}.`
      );
      void triggerAccountEventNotif("email_change_requested", res.email);
      await refresh();
    } catch (e) {
      setError((e as Error).message || "Impossible de modifier l'adresse email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SettingsPageHeader
        title="Adresse e-mail"
        subtitle="Modifiez l'adresse e-mail associée à votre compte ProxyJob."
        icon={Mail}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveEmail();
        }}
        className="soft-card space-y-4 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600">
            Email actuel :{" "}
            <span className="font-semibold text-slate-900">
              {me.user.email || "Aucun email associé"}
            </span>
          </p>
          {me.user.email && me.user.emailVerified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 size={12} aria-hidden="true" /> Vérifié
            </span>
          )}
        </div>

        <div>
          <label htmlFor="param-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
            Nouvelle adresse e-mail
          </label>
          <input
            id="param-email"
            type="email"
            maxLength={160}
            autoComplete="email"
            placeholder="nouveau@exemple.com"
            className={SETTINGS_INPUT_CLS}
            value={emailInput}
            onChange={(e) => {
              setEmailInput(e.target.value);
              if (error) setError("");
              if (success) setSuccess("");
            }}
          />
        </div>

        {me.user.email && (
          <div>
            <label htmlFor="param-email-pass" className="mb-1.5 block text-sm font-semibold text-slate-700">
              Mot de passe actuel <span className="font-medium text-slate-500">(si compte par e-mail)</span>
            </label>
            <input
              id="param-email-pass"
              type="password"
              autoComplete="current-password"
              placeholder="Votre mot de passe actuel"
              className={SETTINGS_INPUT_CLS}
              value={emailPassword}
              onChange={(e) => {
                setEmailPassword(e.target.value);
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
          {busy ? "Envoi en cours…" : "Modifier l'adresse e-mail"}
        </button>
      </form>
    </div>
  );
}
