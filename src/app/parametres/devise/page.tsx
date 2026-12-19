"use client";

import { useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { SettingsPageHeader } from "@/components/settings/SettingsPageHeader";
import { api } from "@/lib/api-client";
import {
  CURRENCY_OPTIONS,
  normalizeCurrency,
  setStoredCurrency,
  type CurrencyCode,
} from "@/lib/currency";
import { useCurrency } from "@/lib/use-currency";
import { CheckCircle2, Coins } from "lucide-react";

export default function ParametresDevisePage() {
  return (
    <AppShell space="client" allowAnySpace title="Devise d'affichage">
      <ParametresDeviseView />
    </AppShell>
  );
}

function ParametresDeviseView() {
  const { me, refresh } = useSession();
  const activeCurrency = useCurrency();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  if (!me || me.emailVerificationRequired) return null;

  async function selectCurrency(next: CurrencyCode) {
    if (busy) return;
    const normalized = normalizeCurrency(next);
    setError("");
    setSaved("");
    setBusy(true);
    setStoredCurrency(normalized);
    try {
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ currency: normalized }),
      });
      await refresh();
      const chosen = CURRENCY_OPTIONS.find((c) => c.code === normalized)?.label ?? normalized;
      setSaved(`Devise enregistrée : ${chosen}.`);
    } catch (e) {
      setError((e as Error).message || "Impossible d'enregistrer la devise.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SettingsPageHeader
        title="Devise d'affichage"
        subtitle="Le Franc CFA (FCFA) est sélectionné par défaut. Choisissez la devise affichée pour vos budgets et tarifs."
        icon={Coins}
      />

      <section className="soft-card space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label="Choix de la devise">
          {CURRENCY_OPTIONS.map((opt) => {
            const selected = activeCurrency === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                disabled={busy}
                aria-pressed={selected}
                onClick={() => void selectCurrency(opt.code)}
                className={`pj-interactive flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border p-4 text-left transition disabled:opacity-60 ${
                  selected
                    ? "border-client-500 bg-client-50 text-client-900 ring-2 ring-client-200"
                    : "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-display text-lg font-bold tabular-nums">{opt.symbol}</span>
                  {selected ? (
                    <CheckCircle2 size={18} aria-hidden="true" className="text-client-600" />
                  ) : opt.code === "XOF" ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      Par défaut
                    </span>
                  ) : null}
                </div>
                <div>
                  <p className="text-sm font-semibold">{opt.shortLabel}</p>
                  <p className="text-xs text-slate-500">{opt.label}</p>
                </div>
              </button>
            );
          })}
        </div>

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
      </section>
    </div>
  );
}
