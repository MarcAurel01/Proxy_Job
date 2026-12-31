"use client";

import { useEffect, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { SETTINGS_INPUT_CLS, SettingsPageHeader } from "@/components/settings/SettingsPageHeader";
import { api } from "@/lib/api-client";
import {
  confirmPhoneVerificationFirebase,
  startPhoneVerificationFirebase,
} from "@/lib/firebase-service";
import { triggerAccountEventNotif } from "@/lib/push-notifications";
import { validatePhone } from "@/lib/validation";
import { CheckCircle2, MessageSquareCode, Phone } from "lucide-react";

export default function ParametresTelephonePage() {
  return (
    <AppShell space="client" allowAnySpace title="Téléphone & SMS OTP">
      <ParametresTelephoneView />
    </AppShell>
  );
}

function ParametresTelephoneView() {
  const { me, refresh } = useSession();
  const [phoneInput, setPhoneInput] = useState(() => me?.user.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [otpStep, setOtpStep] = useState<{ e164: string; verificationId: string } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);

  useEffect(() => {
    if (me?.user.phone && !phoneInput) {
      setPhoneInput(me.user.phone);
    }
  }, [me?.user.phone, phoneInput]);

  if (!me || me.emailVerificationRequired) return null;

  async function savePhone() {
    if (busy) return;
    setError("");
    setSaved("");
    const trimmed = phoneInput.trim();
    if (trimmed) {
      const check = validatePhone(trimmed);
      if (!check.ok) {
        setError(check.error);
        return;
      }
    } else if (!me?.user.email) {
      setError("Un numéro de téléphone reste requis si aucune adresse email n'est associée au compte.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ phone: trimmed }),
      });
      setSaved(trimmed ? "Numéro de téléphone mis à jour." : "Numéro de téléphone retiré.");
      setOtpStep(null);
      setOtpCode("");
      void triggerAccountEventNotif("phone_changed", trimmed || undefined);
      await refresh();
    } catch (e) {
      setError((e as Error).message || "Impossible de mettre à jour le téléphone.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPhoneOtp() {
    if (otpBusy || busy) return;
    setError("");
    setSaved("");
    const target = (phoneInput || me?.user.phone || "").trim();
    if (!target) {
      setError("Saisissez d'abord un numéro au format international (ex. +229 01 97 00 00 00).");
      return;
    }
    setOtpBusy(true);
    try {
      const res = await startPhoneVerificationFirebase(target, "profil-phone-recaptcha");
      setOtpStep(res);
      setOtpCode("");
      setSaved(`Code SMS envoyé à ${res.e164}. Saisissez les 6 chiffres ci-dessous.`);
    } catch (e) {
      setError((e as Error).message || "Impossible d'envoyer le code SMS.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function confirmPhoneOtp() {
    if (!otpStep || otpBusy || busy) return;
    setError("");
    setSaved("");
    setOtpBusy(true);
    try {
      const res = await confirmPhoneVerificationFirebase(
        otpStep.verificationId,
        otpCode,
        otpStep.e164
      );
      setPhoneInput(res.phone);
      setOtpStep(null);
      setOtpCode("");
      setSaved(`Numéro ${res.phone} vérifié par SMS avec succès !`);
      void triggerAccountEventNotif("phone_verified", res.phone);
      await refresh();
    } catch (e) {
      setError((e as Error).message || "Impossible de confirmer le code SMS.");
    } finally {
      setOtpBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SettingsPageHeader
        title="Téléphone & SMS OTP"
        subtitle="Mettez à jour votre numéro de téléphone et vérifiez-le par code SMS."
        icon={Phone}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (otpStep) void confirmPhoneOtp();
          else void savePhone();
        }}
        className="soft-card space-y-4 p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-sm text-slate-600">
            Numéro actuel :{" "}
            <span className="font-semibold text-slate-900 tabular-nums">
              {me.user.phone || "Aucun numéro enregistré"}
            </span>
          </p>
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
            className={`${SETTINGS_INPUT_CLS} tabular-nums`}
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              if (error) setError("");
              if (saved) setSaved("");
              if (otpStep) setOtpStep(null);
            }}
          />
        </div>

        {otpStep && (
          <div className="animate-pj-fade space-y-2.5 rounded-2xl border border-client-200 bg-client-50/40 p-4">
            <label htmlFor="param-phone-otp" className="block text-xs font-semibold text-slate-800">
              Code SMS à 6 chiffres envoyé à {otpStep.e164}
            </label>
            <input
              id="param-phone-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              className={`${SETTINGS_INPUT_CLS} font-sans tabular-nums text-center text-lg tracking-[0.35em]`}
              value={otpCode}
              onChange={(e) => {
                setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                if (error) setError("");
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={otpBusy || otpCode.length !== 6}
                className="pj-btn min-h-11 flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {otpBusy ? "Validation…" : "Confirmer le code SMS"}
              </button>
              <button
                type="button"
                disabled={otpBusy}
                onClick={() => {
                  setOtpStep(null);
                  setOtpCode("");
                }}
                className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} aria-hidden="true" /> {saved}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void sendPhoneOtp()}
            disabled={otpBusy || busy || !(phoneInput || me.user.phone || "").trim()}
            className="pj-btn min-h-11 rounded-2xl border border-client-300 bg-client-50 px-4 py-3 text-sm font-semibold text-client-800 hover:bg-client-100 disabled:opacity-60"
          >
            <MessageSquareCode size={16} aria-hidden="true" />
            {otpBusy ? "Envoi SMS…" : otpStep ? "Renvoyer le code SMS" : "Vérifier par SMS (OTP)"}
          </button>
          <button
            type="button"
            onClick={() => void savePhone()}
            disabled={busy || otpBusy}
            className="pj-btn min-h-11 rounded-2xl bg-client-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
          >
            {busy ? "Enregistrement…" : "Enregistrer le numéro"}
          </button>
        </div>
        <div id="profil-phone-recaptcha" aria-hidden="true" />
      </form>
    </div>
  );
}
