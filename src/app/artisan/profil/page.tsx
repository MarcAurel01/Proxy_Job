"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import { Empty } from "@/components/ui";
import { PortfolioViewerModal } from "@/components/PortfolioViewerModal";
import { PhotoPicker } from "@/components/PhotoPicker";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { api, peekApi } from "@/lib/api-client";
import { AUTRES, CATEGORIES, DAYS } from "@/lib/constants";
import { fileToDataUrl } from "@/lib/image";
import type { MeArtisan, PortfolioItem } from "@/lib/types";
import { Briefcase, CheckCircle2, Eye, FolderOpen, Images, Loader2, Plus, RotateCcw, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";

const MAX_GALLERY_PHOTOS = 10;

export default function ArtisanProfilPage() {
  return (
    <AppShell space="artisan" hideHeader title="Profil pro">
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
  const [portfolioSaved, setPortfolioSaved] = useState(false);
  const portfolioSavedTimerRef = useRef<number | null>(null);
  const [portfolioError, setPortfolioError] = useState("");
  const reqIdRef = useRef(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [viewerModal, setViewerModal] = useState<{ mode?: "compare" | "gallery"; itemId?: string } | null>(null);
  const [portTab, setPortTab] = useState<"before_after" | "gallery">("before_after");
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [galleryBusy, setGalleryBusy] = useState(false);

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
  const [newItem, setNewItem] = useState<{
    title: string;
    beforeUrl: string;
    afterUrl: string;
    galleryUrls: string[];
    description: string;
  }>({ title: "", beforeUrl: "", afterUrl: "", galleryUrls: [], description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      if (portfolioSavedTimerRef.current) window.clearTimeout(portfolioSavedTimerRef.current);
    };
  }, []);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoadError("");
    try {
      const res = await api<{ profile: MeArtisan | null; portfolio: PortfolioItem[] }>("/api/profile");
      if (reqId !== reqIdRef.current) return;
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
      if (reqId !== reqIdRef.current) return;
      setLoadError((e as Error).message || "Impossible de charger votre profil professionnel.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (busy) return;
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

  async function pickGalleryFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPortfolioError("");
    const remaining = MAX_GALLERY_PHOTOS - newItem.galleryUrls.length;
    if (remaining <= 0) {
      setPortfolioError(`Maximum ${MAX_GALLERY_PHOTOS} photos par dossier galerie.`);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      return;
    }
    const batch = files.slice(0, remaining);
    if (files.length > remaining) {
      setPortfolioError(`Seulement ${remaining} photo(s) ajoutée(s) (limite : ${MAX_GALLERY_PHOTOS} par dossier).`);
    }
    setGalleryBusy(true);
    try {
      const converted: string[] = [];
      let failedCount = 0;
      for (const f of batch) {
        try {
          const url = await fileToDataUrl(f, 960, 0.68, 85_000);
          converted.push(url);
        } catch {
          failedCount++;
        }
      }
      if (converted.length > 0) {
        setNewItem((prev) => ({
          ...prev,
          galleryUrls: [...prev.galleryUrls, ...converted].slice(0, MAX_GALLERY_PHOTOS),
        }));
      }
      if (failedCount > 0) {
        setPortfolioError(
          `${failedCount} image${failedCount > 1 ? "s ont" : " a"} été ignorée${failedCount > 1 ? "s" : ""} (format non pris en charge ou trop volumineuse).`
        );
      }
    } finally {
      setGalleryBusy(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
    }
  }

  async function refreshPortfolioOnly() {
    const res = await api<{ portfolio: PortfolioItem[] }>("/api/profile");
    setPortfolio(res.portfolio);
  }

  async function addPortfolio() {
    if (busy) return;
    if (!newItem.title.trim()) {
      setPortfolioError("Donnez un titre à votre réalisation ou dossier.");
      return;
    }
    if (portTab === "before_after" && (!newItem.beforeUrl || !newItem.afterUrl)) {
      setPortfolioError("Ajoutez les deux photos (Avant et Après) pour le comparateur.");
      return;
    }
    if (portTab === "gallery" && newItem.galleryUrls.length === 0) {
      setPortfolioError("Ajoutez au moins 1 image dans votre dossier galerie.");
      return;
    }
    setPortfolioError("");
    setBusy(true);
    try {
      await api("/api/profile", {
        method: "POST",
        body: JSON.stringify({
          action: "portfolio",
          kind: portTab,
          title: newItem.title,
          beforeUrl: newItem.beforeUrl,
          afterUrl: newItem.afterUrl,
          galleryUrls: newItem.galleryUrls,
          description: newItem.description,
        }),
      });
      setNewItem({ title: "", beforeUrl: "", afterUrl: "", galleryUrls: [], description: "" });
      await refreshPortfolioOnly();
      setPortfolioSaved(true);
      if (portfolioSavedTimerRef.current) window.clearTimeout(portfolioSavedTimerRef.current);
      portfolioSavedTimerRef.current = window.setTimeout(() => setPortfolioSaved(false), 2500);
    } catch (e) {
      setPortfolioError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePortfolio(id: string) {
    if (deletingId) return;
    setPortfolioError("");
    setDeletingId(id);
    try {
      await api("/api/profile", {
        method: "POST",
        body: JSON.stringify({ action: "delete-portfolio", itemId: id }),
      });
      setConfirmDeleteId(null);
      setPortfolio((prev) => prev.filter((item) => item.id !== id));
    } catch (e) {
      setPortfolioError((e as Error).message);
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

  if (loading || !me) {
    return (
      <div role="status" aria-label="Chargement du profil professionnel" className="grid grid-cols-1 gap-5 pb-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="pj-skeleton h-20 rounded-3xl" />
          <div className="grid grid-cols-2 gap-3">
            <div className="pj-skeleton h-28 rounded-3xl" />
            <div className="pj-skeleton h-28 rounded-3xl" />
          </div>
          <div className="pj-skeleton h-80 rounded-3xl" />
        </div>
        <div className="pj-skeleton h-96 rounded-3xl lg:col-span-5" />
      </div>
    );
  }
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
            className="pj-btn min-h-11 rounded-2xl bg-artisan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-xs hover:bg-artisan-400"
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
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-artisan-500 focus:bg-white focus:ring-2 focus:ring-artisan-100 sm:text-sm";

  return (
    <div className="grid grid-cols-1 items-start gap-5 pb-4 lg:grid-cols-12">
      <div className="lg:col-span-12">
        <PageHeroHeader
          title="Profil pro"
          subtitle="Présentez votre activité, vos compétences et votre portfolio"
          icon={Briefcase}
          tone="artisan"
        />
      </div>
      <div className="space-y-4 lg:col-span-7">
        {(profile?.proxyjob_id || me?.user?.proxyjob_id) && (
          <ProxyJobIdBadge proxyjobId={profile?.proxyjob_id || me?.user?.proxyjob_id} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="soft-card-hover p-4 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-client-50 text-client-600">
              <Eye size={18} aria-hidden="true" />
            </span>
            <p className="font-display mt-2 text-2xl font-bold text-slate-900">{viewsCount}</p>
            <p className="text-xs font-semibold text-slate-500">Vues du profil</p>
          </div>
          <div className="soft-card-hover p-4 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-artisan-100 text-amber-900">
              <Briefcase size={18} aria-hidden="true" />
            </span>
            <p className="font-display mt-2 text-2xl font-bold text-slate-900">{completedCount}</p>
            <p className="text-xs font-semibold text-slate-500">Prestations réalisées</p>
          </div>
        </div>

        <section className="soft-card p-5">
          <h2 className="mb-3.5 text-sm font-bold text-slate-900">Informations professionnelles</h2>
          <div className="space-y-3.5">
            <div>
              <label htmlFor="artisan-activity" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Activité
              </label>
              <select
                id="artisan-activity"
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
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Statut</span>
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
                        : "border-slate-100 bg-slate-50/60 text-slate-600 hover:bg-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {form.entityType === "entreprise" && (
              <div>
                <label htmlFor="artisan-company" className="mb-1.5 block text-sm font-semibold text-slate-700">
                  Raison sociale
                </label>
                <input
                  id="artisan-company"
                  maxLength={120}
                  className={inputCls}
                  value={form.companyName}
                  onChange={(e) => {
                    setForm({ ...form, companyName: e.target.value });
                    if (error) setError("");
                  }}
                  placeholder="Nom de l'entreprise"
                />
              </div>
            )}
            <div>
              <label htmlFor="artisan-description" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Présentation
              </label>
              <textarea
                id="artisan-description"
                maxLength={1200}
                className={inputCls}
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Décrivez votre expérience, vos spécialités…"
              />
            </div>
            <div>
              <label htmlFor="artisan-skills" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
            <label htmlFor="artisan-hours" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
          <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} /> Profil enregistré !
          </div>
        )}
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="pj-btn min-h-12 w-full rounded-2xl bg-artisan-500 px-6 py-3.5 font-semibold text-slate-950 hover:bg-artisan-400"
        >
          {busy ? "Enregistrement…" : "Enregistrer mon profil"}
        </button>
      </div>

      {/* Colonne Portfolio */}
      <section className="soft-card p-5 lg:col-span-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-slate-900">Portfolio &amp; Galerie</h2>
          {portfolio.length > 0 && (
            <button
              type="button"
              onClick={() => setViewerModal({})}
              className="pj-btn min-h-11 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Images size={14} aria-hidden="true" />
              Voir Portfolio
            </button>
          )}
        </div>
        {portfolio.length > 0 && (
          <div className="mb-4 space-y-2.5">
            {portfolio.map((p) => {
              const isGallery = p.kind === "gallery";
              const count = p.galleryUrls?.length ?? 0;
              const thumb = isGallery ? (p.galleryUrls?.[0] || p.afterUrl || p.beforeUrl) : (p.afterUrl || p.beforeUrl);
              return (
                <div key={p.id} className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5">
                  <div className="flex items-center gap-3">
                    {thumb && (
                      <button
                        type="button"
                        aria-label={`Aperçu ${p.title}`}
                        onClick={() =>
                          setViewerModal({
                            mode: isGallery ? "gallery" : "compare",
                            itemId: p.id,
                          })
                        }
                        className="group shrink-0 overflow-hidden rounded-xl bg-slate-200 transition-transform active:scale-95"
                      >
                        <img src={thumb} alt={p.title} width={80} height={56} loading="lazy" className="h-14 w-20 object-cover transition-transform duration-200 group-hover:scale-105" />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-800">{p.title}</p>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isGallery ? "bg-client-50 text-client-700" : "bg-artisan-100 text-amber-900"
                          }`}
                        >
                          {isGallery ? (
                            <>
                              <FolderOpen size={10} aria-hidden="true" /> {count}/10
                            </>
                          ) : (
                            <>
                              <SlidersHorizontal size={10} aria-hidden="true" /> Avant/Après
                            </>
                          )}
                        </span>
                      </div>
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
                      <span className="font-semibold text-red-700">Supprimer cette réalisation ?</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => deletePortfolio(p.id)}
                          disabled={deletingId === p.id}
                          className="min-h-9 rounded-lg bg-red-600 px-3 font-semibold text-white disabled:opacity-50"
                        >
                          Oui
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-9 rounded-lg bg-white px-3 font-semibold text-slate-700"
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
          {/* Choix du type d'ajout Portfolio */}
          <div role="tablist" aria-label="Type d'ajout portfolio" className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={portTab === "before_after"}
              aria-controls="portfolio-editor-panel"
              onClick={() => {
                setPortTab("before_after");
                if (portfolioError) setPortfolioError("");
              }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-[color,background-color,box-shadow] ${
                portTab === "before_after" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              Avant / Après
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portTab === "gallery"}
              aria-controls="portfolio-editor-panel"
              onClick={() => {
                setPortTab("gallery");
                if (portfolioError) setPortfolioError("");
              }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-[color,background-color,box-shadow] ${
                portTab === "gallery" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FolderOpen size={13} aria-hidden="true" />
              Dossier (max 10)
            </button>
          </div>

          <div id="portfolio-editor-panel" role="tabpanel" className="space-y-3">
            <input
              aria-label={portTab === "gallery" ? "Nom du dossier galerie" : "Titre de la réalisation"}
              maxLength={120}
              className={inputCls}
              placeholder={portTab === "gallery" ? "Nom du dossier (ex. Rénovation salle de bain)" : "Titre de la réalisation"}
              value={newItem.title}
              onChange={(e) => {
                setNewItem({ ...newItem, title: e.target.value });
                if (portfolioError) setPortfolioError("");
              }}
            />

            {portTab === "before_after" ? (
              <div className="rounded-2xl border border-slate-200/75 bg-slate-50/70 p-3.5">
                <p className="mb-2.5 text-xs font-semibold text-slate-600">Photos avant / après (tous formats d&apos;image)</p>
                <div className="flex flex-col gap-2.5">
                  <PhotoPicker
                    value={newItem.beforeUrl}
                    onChange={(v) => {
                      setNewItem({ ...newItem, beforeUrl: v });
                      if (portfolioError) setPortfolioError("");
                    }}
                    label="Photo avant"
                    small
                  />
                  <PhotoPicker
                    value={newItem.afterUrl}
                    onChange={(v) => {
                      setNewItem({ ...newItem, afterUrl: v });
                      if (portfolioError) setPortfolioError("");
                    }}
                    label="Photo après"
                    small
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-2xl border border-slate-200/75 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-600">Images du dossier</p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-client-700 ring-1 ring-client-200">
                    {newItem.galleryUrls.length} / {MAX_GALLERY_PHOTOS} photos
                  </span>
                </div>

                {newItem.galleryUrls.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
                    {newItem.galleryUrls.map((url, idx) => (
                      <div key={idx} className="relative aspect-square">
                        <div className="h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                          <img src={url} alt={`Aperçu ${idx + 1}`} className="h-full w-full object-cover" />
                        </div>
                        <button
                          type="button"
                          aria-label={`Retirer la photo ${idx + 1}`}
                          onClick={() =>
                            setNewItem((prev) => ({
                              ...prev,
                              galleryUrls: prev.galleryUrls.filter((_, i) => i !== idx),
                            }))
                          }
                          className="absolute -right-2 -top-2 flex h-11 w-11 items-center justify-center rounded-full text-white"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/90 shadow-sm transition-colors hover:bg-red-600">
                            <X size={12} aria-hidden="true" />
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif"
                  multiple
                  className="hidden"
                  onChange={pickGalleryFiles}
                  disabled={galleryBusy || newItem.galleryUrls.length >= MAX_GALLERY_PHOTOS}
                />
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={galleryBusy || newItem.galleryUrls.length >= MAX_GALLERY_PHOTOS}
                  className="pj-interactive flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-client-300 disabled:opacity-50"
                >
                  {galleryBusy ? <Loader2 size={14} className="animate-spin text-client-600" /> : <Upload size={14} className="text-client-600" />}
                  {galleryBusy
                    ? "Traitement des images…"
                    : newItem.galleryUrls.length >= MAX_GALLERY_PHOTOS
                      ? "Limite de 10 images atteinte"
                      : "Ajouter des photos (max 10)"}
                </button>
              </div>
            )}

            <input
              aria-label="Description courte de la réalisation"
              maxLength={240}
              className={inputCls}
              placeholder="Description courte"
              value={newItem.description}
              onChange={(e) => {
                setNewItem({ ...newItem, description: e.target.value });
                if (portfolioError) setPortfolioError("");
              }}
            />

            {portfolioError && (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                {portfolioError}
              </div>
            )}
            {portfolioSaved && (
              <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={15} aria-hidden="true" /> Ajouté au portfolio !
              </div>
            )}

            <button
              type="button"
              onClick={addPortfolio}
              disabled={busy || galleryBusy}
              className="pj-btn min-h-11 w-full rounded-2xl border-2 border-dashed border-artisan-300 bg-artisan-50/75 px-4 py-3 text-sm font-semibold text-amber-900 hover:bg-artisan-100/70"
            >
              <Plus size={16} />
              {portTab === "gallery" ? "Créer ce dossier galerie" : "Ajouter Avant / Après"}
            </button>
          </div>
        </div>
      </section>
      {viewerModal !== null && portfolio.length > 0 && (
        <PortfolioViewerModal
          items={portfolio}
          initialMode={viewerModal.mode}
          initialItemId={viewerModal.itemId}
          onClose={() => setViewerModal(null)}
        />
      )}
    </div>
  );
}
