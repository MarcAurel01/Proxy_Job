"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { Spinner } from "@/components/ui";
import { PhotoPicker } from "@/components/PhotoPicker";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES, DAYS } from "@/lib/constants";
import type { MeArtisan } from "@/lib/types";
import { CheckCircle2, Eye, Briefcase, Trash2, Plus } from "lucide-react";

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
  const [profile, setProfile] = useState<MeArtisan | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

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
  const [newItem, setNewItem] = useState({ title: "", beforeUrl: "", afterUrl: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await api<{ profile: MeArtisan; portfolio: PortfolioItem[] }>("/api/profile");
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
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setError("");
    setBusy(true);
    try {
      const resolvedActivity =
        form.activity === AUTRES ? form.customActivity.trim() : form.activity;
      if (form.activity === AUTRES && !resolvedActivity) {
        setError("Précisez votre activité dans le champ prévu.");
        return;
      }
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
      setTimeout(() => setSaved(false), 2500);
      refresh();
      load();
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
    setError("");
    try {
      await api("/api/profile", {
        method: "POST",
        body: JSON.stringify({ action: "delete-portfolio", itemId: id }),
      });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function toggleDay(d: string) {
    setForm((f) => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d],
    }));
  }

  if (loading || !profile || !me) return <Spinner />;

  const inputCls =
    "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-artisan-500 focus:ring-2 focus:ring-artisan-100";

  return (
    <div className="space-y-4 pb-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-4 text-center shadow-sm">
          <Eye size={18} className="mx-auto text-client-600" />
          <p className="mt-1 text-xl font-extrabold text-gray-900">{profile.views}</p>
          <p className="text-[11px] font-semibold text-gray-400">Vues du profil</p>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4 text-center shadow-sm">
          <Briefcase size={18} className="mx-auto text-artisan-600" />
          <p className="mt-1 text-xl font-extrabold text-gray-900">{profile.completedJobs}</p>
          <p className="text-[11px] font-semibold text-gray-400">Prestations réalisées</p>
        </div>
      </div>

      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-gray-900">Informations professionnelles</h2>
        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Activité</label>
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
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Statut</label>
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
              <input id="artisan-company" className={inputCls} value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="Nom de l'entreprise" />
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Présentation</label>
            <textarea className={inputCls} rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Décrivez votre expérience, vos spécialités…" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Compétences (séparées par des virgules)</label>
            <input className={inputCls} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} placeholder="Dépannage, Installation, Chauffage" />
          </div>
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
                form.days.includes(d) ? "border-artisan-500 bg-artisan-50 text-artisan-600" : "border-gray-100 bg-white text-gray-500"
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

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}
      {saved && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-bold text-green-700">
          <CheckCircle2 size={16} /> Profil enregistré !
        </div>
      )}
      <button
        onClick={save}
        disabled={busy}
        className="w-full rounded-2xl bg-artisan-500 px-6 py-4 font-bold text-gray-900 shadow-md transition active:scale-95 disabled:opacity-60"
      >
        {busy ? "Enregistrement…" : "Enregistrer mon profil"}
      </button>

      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-gray-900">Portfolio (avant / après)</h2>
        {portfolio.length > 0 && (
          <div className="mb-4 space-y-2">
            {portfolio.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl bg-gray-50 p-2.5">
                {p.afterUrl && <img src={p.afterUrl} alt={p.title} loading="lazy" className="h-14 w-20 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-gray-800">{p.title}</p>
                  {p.description && <p className="truncate text-xs text-gray-500">{p.description}</p>}
                </div>
                <button
                  type="button"
                  aria-label={`Supprimer ${p.title}`}
                  onClick={() => deletePortfolio(p.id)}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-red-400 hover:bg-red-50"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <input className={inputCls} placeholder="Titre de la réalisation" value={newItem.title} onChange={(e) => setNewItem({ ...newItem, title: e.target.value })} />
          <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
            <p className="mb-2 text-xs font-bold text-gray-600">Photos avant / après</p>
            <div className="flex flex-col gap-2">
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
          <input className={inputCls} placeholder="Description courte" value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} />
          <button
            onClick={addPortfolio}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-artisan-300 px-4 py-3 text-sm font-bold text-artisan-600 transition active:scale-95"
          >
            <Plus size={16} /> Ajouter au portfolio
          </button>
        </div>
      </section>
    </div>
  );
}
