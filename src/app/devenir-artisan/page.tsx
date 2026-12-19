"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { LocationBar } from "@/components/LocationBar";
import { Spinner } from "@/components/ui";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES, DAYS } from "@/lib/constants";
import { CheckCircle2, Wrench } from "lucide-react";

/**
 * Parcours « Devenir Jobeur » : un client active son espace Jobeur sans
 * créer de nouveau compte. Seules les informations professionnelles sont
 * demandées ; l'identité reste partagée.
 */
export default function DevenirArtisanPage() {
  return (
    <SessionProvider>
      <DevenirArtisanView />
    </SessionProvider>
  );
}

function DevenirArtisanView() {
  const router = useRouter();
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
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!sessionLoading && (!me || me.emailVerificationRequired)) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
      return;
    }
    if (me && me.spaces.includes("artisan") && !done) {
      router.replace("/artisan");
    }
  }, [me, done, sessionLoading, router]);

  if (sessionLoading || !me || me.emailVerificationRequired) return <Spinner tone="artisan" />;

  const inputCls =
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-artisan-500 focus:bg-white focus:ring-2 focus:ring-artisan-100 sm:text-sm";

  async function submit() {
    if (busy) return;
    setError("");
    const activity = form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (form.activity === AUTRES && !activity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    if (form.entityType === "entreprise" && !form.companyName.trim()) {
      setError("Saisissez la raison sociale de votre entreprise.");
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
      setDone(true);
      await refresh();
      timerRef.current = window.setTimeout(() => {
        router.replace("/artisan");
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
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          <BackButton fallbackHref="/profil" />
          <h1 className="font-display text-lg font-bold text-slate-900">Devenir Jobeur</h1>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-3xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {done && (
          <div role="status" className="animate-pj-pop flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={17} /> Espace Jobeur activé ! Redirection…
          </div>
        )}

        <div className="rounded-3xl bg-gradient-to-br from-artisan-300 via-artisan-500 to-artisan-400 p-6 text-slate-950 shadow-[var(--shadow-float-artisan)]">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-artisan-400">
              <Wrench size={22} />
            </span>
            <div>
              <p className="text-base font-semibold">Votre espace Jobeur</p>
              <p className="text-xs font-semibold text-slate-800 sm:text-sm">
                Même compte, même identité — activez simplement votre profil professionnel.
              </p>
            </div>
          </div>
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-5"
        >
          <section className="soft-card space-y-3.5 p-5 sm:p-6">
            <h2 className="text-sm font-bold text-slate-900">Informations professionnelles</h2>
            <div>
              <label htmlFor="become-activity" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Votre activité *
              </label>
              <select
                id="become-activity"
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
                  aria-label="Précisez votre activité"
                  maxLength={80}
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
              <div className="grid grid-cols-2 gap-2.5">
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
                    onClick={() => {
                      setForm({ ...form, entityType: val });
                      if (error) setError("");
                    }}
                    className={`pj-interactive min-h-11 rounded-2xl border-2 px-4 py-2.5 text-sm font-semibold ${
                      form.entityType === val
                        ? "border-artisan-500 bg-artisan-50 text-slate-900 shadow-xs"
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
                <label htmlFor="become-company" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Raison sociale
                </label>
                <input
                  id="become-company"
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
            <div>
              <label htmlFor="become-desc" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Présentation
              </label>
              <textarea
                id="become-desc"
                maxLength={1200}
                className={inputCls}
                rows={4}
                placeholder="Décrivez votre expérience, vos spécialités…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="become-skills" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Compétences (séparées par des virgules)
              </label>
              <input
                id="become-skills"
                maxLength={240}
                className={inputCls}
                placeholder="Dépannage, Installation, Chauffage"
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
              />
            </div>
          </section>

          <section className="soft-card p-5 sm:p-6">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Disponibilité</h2>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={form.days.includes(d)}
                  onClick={() => toggleDay(d)}
                  className={`pj-interactive min-h-11 rounded-xl border-2 px-3.5 py-2 text-xs font-semibold ${
                    form.days.includes(d)
                      ? "border-artisan-500 bg-artisan-50 text-slate-900 shadow-xs"
                      : "border-slate-100 bg-slate-50/70 text-slate-600 hover:bg-white"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="mt-3.5">
              <label htmlFor="become-hours" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Horaires
              </label>
              <input id="become-hours" maxLength={80} className={inputCls} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
            </div>
          </section>

          <section className="soft-card p-5 sm:p-6">
            <h2 className="mb-2 text-sm font-bold text-slate-900">Zone d&apos;intervention</h2>
            <p className="mb-3 text-xs text-slate-600">
              Définissez votre position ou ville pour apparaître dans les recherches des clients autour de vous.
            </p>
            <LocationBar tone="artisan" />
          </section>

          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="pj-btn min-h-12 w-full rounded-2xl bg-artisan-500 px-6 py-3.5 font-semibold text-slate-950 hover:bg-artisan-400"
          >
            {busy ? "Activation…" : "Activer mon espace Jobeur"}
          </button>
          <p className="text-center text-xs text-slate-600">
            Vous pourrez ensuite basculer entre Client et Jobeur depuis l&apos;en-tête, sans reconnexion.
          </p>
        </form>
      </main>
    </div>
  );
}
