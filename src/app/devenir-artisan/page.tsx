"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SessionProvider, useSession } from "@/components/AppShell";
import { Spinner } from "@/components/ui";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES, DAYS } from "@/lib/constants";
import { ArrowLeft, CheckCircle2, Wrench } from "lucide-react";

/**
 * Parcours « Devenir Artisan » : un client active son espace Artisan sans
 * créer de nouveau compte. Seules les informations professionnelles sont
 * demandées ; l&apos;identité (nom, email, mot de passe) reste partagée.
 */
export default function DevenirArtisanPage() {
  return (
    <SessionProvider>
      <DevenirArtisanView />
    </SessionProvider>
  );
}

function DevenirArtisanView() {
  const { me, loading: sessionLoading, refresh } = useSession();
  const [form, setForm] = useState({
    activity: "Bricolage",
    customActivity: "",
    entityType: "particulier" as "particulier" | "entreprise",
    companyName: "",
    description: "",
    skills: "",
    days: [] as string[],
    hours: "9h - 18h",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!sessionLoading && !me) {
      window.location.href = "/auth";
      return;
    }
    // Déjà artisan ? rien à faire ici.
    if (me && me.spaces.includes("artisan")) {
      window.location.href = "/artisan";
    }
  }, [me, sessionLoading]);

  if (sessionLoading || !me) return <Spinner />;

  const inputCls =
    "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-artisan-500 focus:ring-2 focus:ring-artisan-100";

  async function submit() {
    setError("");
    let activity = form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (form.activity === AUTRES && !activity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/spaces", {
        method: "POST",
        body: JSON.stringify({
          space: "artisan",
          profile: {
            activity,
            entityType: form.entityType,
            companyName: form.companyName,
            description: form.description,
            skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
            availability: { days: form.days, hours: form.hours },
          },
        }),
      });
      await refresh();
      setDone(true);
      setTimeout(() => {
        window.location.href = "/artisan";
      }, 1200);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function toggleDay(d: string) {
    setForm((f) => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d],
    }));
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-gray-50">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="flex items-center gap-3 px-4 py-3">
          <Link href="/profil" className="rounded-full p-1.5 text-gray-600 hover:bg-gray-100">
            <ArrowLeft size={20} />
          </Link>
          <p className="text-lg font-extrabold text-gray-900">Devenir Artisan</p>
        </div>
      </header>

      <main className="space-y-4 px-4 py-4 pb-16">
        {done && (
          <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-bold text-green-700">
            <CheckCircle2 size={17} /> Espace Artisan activé ! Redirection…
          </div>
        )}

        <div className="rounded-2xl bg-gradient-to-br from-artisan-300 to-artisan-500 p-5 text-gray-900">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-artisan-300">
              <Wrench size={20} />
            </span>
            <div>
              <p className="font-extrabold">Votre espace Artisan 🛠️</p>
              <p className="text-xs font-semibold text-gray-700">
                Même compte, même identité — activez simplement votre profil professionnel.
              </p>
            </div>
          </div>
        </div>

        <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-gray-900">Informations professionnelles</h2>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Votre activité *</label>
            <select className={inputCls} value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })}>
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
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Vous êtes…</label>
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
                      ? "border-artisan-500 bg-artisan-50 text-artisan-600"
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
              <label className="mb-1.5 block text-sm font-bold text-gray-700">Raison sociale</label>
              <input
                className={inputCls}
                placeholder="Nom de l&apos;entreprise"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              />
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Présentation</label>
            <textarea
              className={inputCls}
              rows={4}
              placeholder="Décrivez votre expérience, vos spécialités…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Compétences (séparées par des virgules)</label>
            <input
              className={inputCls}
              placeholder="Dépannage, Installation, Chauffage"
              value={form.skills}
              onChange={(e) => setForm({ ...form, skills: e.target.value })}
            />
          </div>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-gray-900">Disponibilité</h2>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <button
                key={d}
                onClick={() => toggleDay(d)}
                className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition ${
                  form.days.includes(d)
                    ? "border-artisan-500 bg-artisan-50 text-artisan-600"
                    : "border-gray-100 bg-white text-gray-500"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="mt-3">
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Horaires</label>
            <input className={inputCls} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </div>
        </section>

        {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

        <button
          onClick={submit}
          disabled={busy}
          className="w-full rounded-2xl bg-artisan-500 px-6 py-4 font-bold text-gray-900 shadow-md transition active:scale-95 disabled:opacity-60"
        >
          {busy ? "Activation…" : "Activer mon espace Artisan"}
        </button>
        <p className="text-center text-[11px] text-gray-400">
          Vous pourrez ensuite basculer entre Client et Artisan depuis l&apos;en-tête, sans reconnexion.
        </p>
      </main>
    </div>
  );
}
