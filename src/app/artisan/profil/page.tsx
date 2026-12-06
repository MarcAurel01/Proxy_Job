"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { Empty, Spinner } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { PhotoPicker } from "@/components/PhotoPicker";
import { api, peekApi } from "@/lib/api-client";
import { AUTRES, CATEGORIES, DAYS } from "@/lib/constants";
import type { MeArtisan } from "@/lib/types";
import { Briefcase, CheckCircle2, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";

type PortfolioItem = {
  id: string;
  title: string;
  beforeUrl: string;
  afterUrl: string;
  description: string | null;
};

export default function ArtisanProfilPage() {
  return (
    <AppShell space="artisan" title="Profil pro">
      <ProfilEditor />
    </AppShell>
  );
}

function ProfilEditor() {
  const { me, refresh } = useSession();
  const initial = peekApi<{ profile: MeArtisan | null; portfolio: PortfolioItem[] }>("/api/profile");
  const [profile, setProfile] = useState<MeArtisan | null>(() => initial?.profile ?? null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(() => initial?.portfolio ?? []);
  const [loading, setLoading] = useState(() => !initial);
  const [loadError, setLoadError] = useState("");
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);

  const [form, setForm] = useState(() => {
    const p = initial?.profile;
    if (!p) {
      return {
        activity: "Bricolage",
        customActivity: "",
        entityType: "particulier" as "particulier" | "entreprise",
        companyName: "",
        description: "",
        skills: "",
        days: [] as string[],
        hours: "9h - 18h",
      };
    }
    const isCustom = !CATEGORIES.some((c) => c.name === p.activity);
    return {
      activity: isCustom ? AUTRES : p.activity,
      customActivity: isCustom ? p.activity : "",
      entityType: p.entityType,
      companyName: p.companyName ?? "",
      description: p.description ?? "",
      skills: (p.skills ?? []).join(", "),
      days: p.availability?.days ?? [],
      hours: p.availability?.hours ?? "9h - 18h",
    };
  });
  const [newItem, setNewItem] = useState({ title: "", beforeUrl: "", afterUrl: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await api<{ profile: MeArtisan | null; portfolio: PortfolioItem[] }>("/api/profile");
      setProfile(res.profile);
      setPortfolio(res.portfolio);
      if (res.profile) {
        const activity = res.profile.activity;
        const isCustom = !CATEGORIES.some((c) => c.name === activity);
        setForm({
          activity: isCustom ? AUTRES : activity,
          customActivity: isCustom ? activity : "",
          entityType: res.profile.entityType,
          companyName: res.profile.companyName ?? "",
          description: res.profile.description ?? "",
          skills: (res.profile.skills ?? []).join(", "),
          days: res.profile.availability?.days ?? [],
          hours: res.profile.availability?.hours ?? "9h - 18h",
        });
      }
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger votre profil professionnel.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setError("");
    const resolvedActivity =
      form.activity === AUTRES ? form.customActivity.trim() : form.activity;
    if (form.activity === AUTRES && !resolvedActivity) {
      setError("Précisez votre activité dans le champ prévu.");
      return;
    }
    if (form.entityType === "entreprise" && !form.companyName.trim()) {
      setError("Saisissez la raison sociale de votre entreprise.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          activity: resolvedActivity,
          entityType: form.entityType,
          companyName: form.companyName,
          description: form.description,
          skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
          availability: { days: form.days, hours: form.hours },
        }),
      });
      setSaved(true);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = window.setTimeout(() => setSaved(false), 2500);
      await Promise.all([refresh(), load()]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addPortfolio() {
    if (!newItem.title.trim()) {
      setError("Donnez un titre à votre réalisation.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await api("/api/profile", {
        method: "POST",
        body: JSON.stringify({
          action: "portfolio",
          title: newItem.title,
          beforeUrl: newItem.beforeUrl,
          afterUrl: newItem.afterUrl,
          description: newItem.description,
        }),
      });
      setNewItem({ title: "", beforeUrl: "", afterUrl: "", description: "" });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePortfolio(id: string) {
    if (deletingId) return;
    setError("");
    setDeletingId(id);
    try {
      await api("/api/profile", {
        method: "POST",
        body: JSON.stringify({ action: "delete-portfolio", itemId: id }),
      });
      setConfirmDeleteId(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeletingId(null);
    }
  }

  function toggleDay(d: string) {
    setForm((f) => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d],
    }));
  }

  if (loading || !me) return <Spinner tone="artisan" />;
  if (loadError) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-8">
        <Empty icon={Briefcase} tone="artisan" title="Erreur de chargement" text={loadError} />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-artisan-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-xs"
          >
            <RotateCcw size={15} aria-hidden="true" /> Réessayer
          </button>
        </div>
      </div>
    );
  }
  const viewsCount = profile?.views ?? 0;
  const completedCount = profile?.completedJobs ?? 0;

  const inputCls =
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-artisan-500 focus:bg-white focus:ring-2 focus:ring-artisan-100";

  return (
    <div className="grid grid-cols-1 items-start gap-5 pb-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <div className="grid grid-cols-2 gap-3">
          <div className="soft-card p-4 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-client-50 text-client-600">
              <Eye size={18} />
            </span>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">{viewsCount}</p>
            <p className="text-xs font-semibold text-slate-400">Vues du profil</p>
          </div>
          <div className="soft-card p-4 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-artisan-100 text-amber-900">
              <Briefcase size={18} />
            </span>
            <p className="mt-2 text-2xl font-extrabold text-slate-900">{completedCount}</p>
            <p className="text-xs font-semibold text-slate-400">Prestations réalisées</p>
          </div>
        </div>

        <section className="soft-card p-5">
          <h2 className="mb-3.5 text-sm font-extrabold text-slate-900">Informations professionnelles</h2>
          <div className="space-y-3.5">
            <div>
              <label htmlFor="artisan-activity" className="mb-1.5 block text-sm font-bold text-slate-700">
                Activité
              </label>
              <select
                id="artisan-activity"
                className={inputCls}
                value={form.activity}
                onChange={(e) => setForm({ ...form, activity: e.target.value })}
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
                  className={`${inputCls} mt-2`}
                  placeholder="Précisez votre activité (ex. serrurier, vétérinaire…)"
                  value={form.customActivity}
                  onChange={(e) => setForm({ ...form, customActivity: e.target.value })}
                />
              )}
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-bold text-slate-700">Statut</span>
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
                    onClick={() => setForm({ ...form, entityType: val })}
                    className={`min-h-11 rounded-2xl border-2 px-4 py-2.5 text-sm font-bold transition ${
                      form.entityType === val
                        ? "border-artisan-500 bg-artisan-50 text-slate-900"
                        : "border-slate-100 bg-slate-50/60 text-slate-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {form.entityType === "entreprise" && (
              <div>
                <label htmlFor="artisan-company" className="mb-1.5 block text-sm font-bold text-slate-700">
                  Raison sociale
                </label>
                <input
                  id="artisan-company"
                  className={inputCls}
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  placeholder="Nom de l'entreprise"
                />
              </div>
            )}
            <div>
              <label htmlFor="artisan-description" className="mb-1.5 block text-sm font-bold text-slate-700">
                Présentation
              </label>
              <textarea
                id="artisan-description"
                className={inputCls}
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Décrivez votre expérience, vos spécialités…"
              />
            </div>
            <div>
              <label htmlFor="artisan-skills" className="mb-1.5 block text-sm font-bold text-slate-700">
                Compétences (séparées par des virgules)
              </label>
              <input
                id="artisan-skills"
                className={inputCls}
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
                placeholder="Dépannage, Installation, Chauffage"
              />
            </div>
          </div>
        </section>

        <section className="soft-card p-5">
          <h2 className="mb-3 text-sm font-extrabold text-slate-900">Disponibilité</h2>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={form.days.includes(d)}
                onClick={() => toggleDay(d)}
                className={`min-h-10 rounded-xl border-2 px-3.5 py-2 text-xs font-bold transition ${
                  form.days.includes(d)
                    ? "border-artisan-500 bg-artisan-50 text-slate-900"
                    : "border-slate-100 bg-slate-50/70 text-slate-500"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="mt-3.5">
            <label htmlFor="artisan-hours" className="mb-1.5 block text-sm font-bold text-slate-700">
              Horaires
            </label>
            <input id="artisan-hours" className={inputCls} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}
        {saved && (
          <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
            <CheckCircle2 size={16} /> Profil enregistré !
          </div>
        )}
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="min-h-12 w-full rounded-2xl bg-artisan-500 px-6 py-3.5 font-extrabold text-slate-950 shadow-md transition-transform duration-150 active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? "Enregistrement…" : "Enregistrer mon profil"}
        </button>
      </div>

      {/* Colonne Portfolio */}
      <section className="soft-card p-5 lg:col-span-5">
        <h2 className="mb-3.5 text-sm font-extrabold text-slate-900">Portfolio (avant / après)</h2>
        {portfolio.length > 0 && (
          <div className="mb-4 space-y-2.5">
            {portfolio.map((p, idx) => {
              const thumb = p.afterUrl || p.beforeUrl;
              return (
                <div key={p.id} className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5">
                  <div className="flex items-center gap-3">
                    {thumb && (
                      <button
                        type="button"
                        aria-label={`Aperçu ${p.title}`}
                        onClick={() => setPreviewIdx(idx)}
                        className="shrink-0 overflow-hidden rounded-xl bg-slate-200 transition-transform active:scale-95"
                      >
                        <img src={thumb} alt={p.title} width={80} height={56} loading="lazy" className="h-14 w-20 object-cover" />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-800">{p.title}</p>
                      {p.description && <p className="truncate text-xs text-slate-500">{p.description}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label={`Supprimer ${p.title}`}
                      onClick={() => setConfirmDeleteId(confirmDeleteId === p.id ? null : p.id)}
                      disabled={deletingId === p.id}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-red-500 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                  {confirmDeleteId === p.id && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs">
                      <span className="font-bold text-red-700">Supprimer cette réalisation ?</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => deletePortfolio(p.id)}
                          disabled={deletingId === p.id}
                          className="min-h-9 rounded-lg bg-red-600 px-3 font-bold text-white disabled:opacity-50"
                        >
                          Oui
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-9 rounded-lg bg-white px-3 font-bold text-slate-700"
                        >
                          Non
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="space-y-3">
          <input
            aria-label="Titre de la réalisation"
            className={inputCls}
            placeholder="Titre de la réalisation"
            value={newItem.title}
            onChange={(e) => setNewItem({ ...newItem, title: e.target.value })}
          />
          <div className="rounded-2xl border border-slate-200/75 bg-slate-50/70 p-3.5">
            <p className="mb-2.5 text-xs font-bold text-slate-600">Photos avant / après</p>
            <div className="flex flex-col gap-2.5">
              <PhotoPicker
                value={newItem.beforeUrl}
                onChange={(v) => setNewItem({ ...newItem, beforeUrl: v })}
                label="Photo avant"
                small
              />
              <PhotoPicker
                value={newItem.afterUrl}
                onChange={(v) => setNewItem({ ...newItem, afterUrl: v })}
                label="Photo après"
                small
              />
            </div>
          </div>
          <input
            aria-label="Description courte de la réalisation"
            className={inputCls}
            placeholder="Description courte"
            value={newItem.description}
            onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
          />
          <button
            type="button"
            onClick={addPortfolio}
            disabled={busy}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-artisan-300 bg-artisan-50/60 px-4 py-3 text-sm font-bold text-amber-900 transition-transform active:scale-[0.98]"
          >
            <Plus size={16} /> Ajouter au portfolio
          </button>
        </div>
      </section>
      {previewIdx !== null && portfolio.length > 0 && (
        <Lightbox
          gallery
          initialIndex={previewIdx}
          onClose={() => setPreviewIdx(null)}
          images={portfolio.map((p) => ({
            src: p.afterUrl || p.beforeUrl || "",
            alt: p.title,
          }))}
        />
      )}
    </div>
  );
}
