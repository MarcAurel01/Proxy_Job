"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferCard } from "@/components/cards";
import { Badge, CategoryTile, Empty, SkeletonList } from "@/components/ui";
import { LocationBar } from "@/components/LocationBar";
import { PhotoPicker } from "@/components/PhotoPicker";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES } from "@/lib/constants";
import { getStoredLocation, LOCATION_EVENT, type StoredLocation } from "@/lib/location";
import type { OfferItem } from "@/lib/types";
import { CheckCircle2, ClipboardList, Lightbulb, Zap } from "lucide-react";

type Tab = "active" | "done" | "new";

export default function OffresPage() {
  return (
    <AppShell space="client" title="Demandes">
      <OffresView />
    </AppShell>
  );
}

function OffresView() {
  const { refresh } = useSession();
  const [tab, setTab] = useState<Tab>("active");
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  const [form, setForm] = useState({
    title: "",
    category: "Plomberie",
    customCategory: "",
    description: "",
    budget: "",
    urgent: false,
    imageUrl: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offerPos, setOfferPos] = useState<StoredLocation | null>(null);

  useEffect(() => {
    const sync = () => setOfferPos(getStoredLocation());
    sync();
    window.addEventListener(LOCATION_EVENT, sync);
    return () => window.removeEventListener(LOCATION_EVENT, sync);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await api<{ offers: OfferItem[] }>("/api/offers?mine=1");
      setOffers(res.offers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setTab("new");
      setForm((f) => ({ ...f, urgent: params.get("urgent") === "1" }));
    }
  }, [load]);

  const active = offers.filter((o) => o.status === "open" || o.status === "in_progress");
  const done = offers.filter((o) => o.status === "completed" || o.status === "cancelled");

  async function createOffer() {
    setError("");
    if (!form.title.trim() || !form.description.trim()) {
      setError("Titre et description sont obligatoires.");
      return;
    }
    const resolvedCategory =
      form.category === AUTRES ? form.customCategory.trim() : form.category;
    if (form.category === AUTRES && !resolvedCategory) {
      setError("Précisez la catégorie dans le champ prévu.");
      return;
    }
    if (!offerPos) {
      setError("Définissez votre position GPS ou choisissez votre ville avant de publier.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/offers", {
        method: "POST",
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          category: resolvedCategory,
          budget: form.budget ? Number(form.budget) : null,
          urgent: form.urgent,
          imageUrl: form.imageUrl,
          lat: offerPos.lat,
          lng: offerPos.lng,
          city: offerPos.city || "",
        }),
      });
      setForm({ title: "", category: "Plomberie", customCategory: "", description: "", budget: "", urgent: false, imageUrl: "" });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      setTab("active");
      refresh();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    "w-full rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100";

  return (
    <div className="space-y-5">
      <div className="mx-auto grid max-w-xl grid-cols-3 rounded-2xl bg-slate-200/70 p-1">
        {(
          [
            ["active", "En cours"],
            ["done", "Terminées"],
            ["new", "Nouvelle"],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setTab(val)}
            className={`min-h-11 rounded-xl py-2.5 text-sm font-bold transition ${
              tab === val ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {saved && (
        <div role="status" className="mx-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
          <CheckCircle2 size={17} /> Demande publiée ! Les jobeurs proches ont été notifiés.
        </div>
      )}

      {tab === "new" ? (
        <div className="soft-card mx-auto max-w-2xl space-y-4 p-5 sm:p-7">
          <div>
            <label htmlFor="offer-title" className="mb-1.5 block text-sm font-bold text-slate-700">
              Titre de la demande *
            </label>
            <input
              id="offer-title"
              className={inputCls}
              placeholder="ex. Fuite d'eau sous l'évier"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="offer-category" className="mb-1.5 block text-sm font-bold text-slate-700">
                Catégorie
              </label>
              <select
                id="offer-category"
                className={inputCls}
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              {form.category === AUTRES && (
                <input
                  className={`${inputCls} mt-2`}
                  placeholder="Précisez le service recherché (ex. serrurerie, garde d'animaux…)"
                  value={form.customCategory}
                  onChange={(e) => setForm({ ...form, customCategory: e.target.value })}
                />
              )}
            </div>
            <div>
              <label htmlFor="offer-budget" className="mb-1.5 block text-sm font-bold text-slate-700">
                Budget estimé (€)
              </label>
              <input
                id="offer-budget"
                className={inputCls}
                type="number"
                placeholder="ex. 150"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label htmlFor="offer-desc" className="mb-1.5 block text-sm font-bold text-slate-700">
              Description détaillée *
            </label>
            <textarea
              id="offer-desc"
              className={inputCls}
              rows={4}
              placeholder="Décrivez précisément votre besoin : surface, matériaux, contraintes…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-400">Une description précise attire de meilleures propositions.</p>
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-bold text-slate-700">Photo du besoin (optionnel)</span>
            <PhotoPicker
              value={form.imageUrl}
              onChange={(v) => setForm({ ...form, imageUrl: v })}
              label="Joindre une photo"
            />
          </div>
          <label className="flex min-h-12 cursor-pointer items-center justify-between rounded-2xl border border-red-200/80 bg-red-50/80 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-bold text-red-700">
              <Zap size={16} /> Mode urgence
            </span>
            <input
              type="checkbox"
              checked={form.urgent}
              onChange={(e) => setForm({ ...form, urgent: e.target.checked })}
              className="h-5 w-5 accent-red-600"
            />
          </label>
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <LocationBar tone="client" onChange={(p) => setOfferPos(p)} />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-600">{error}</p>}
          <button
            type="button"
            onClick={createOffer}
            disabled={busy}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-6 py-3.5 font-bold shadow-md transition-transform duration-150 active:scale-[0.98] disabled:opacity-60 ${
              form.urgent ? "bg-red-600 text-white" : "bg-client-600 text-white"
            }`}
          >
            {form.urgent && <Zap size={17} />}
            {busy ? "Publication…" : form.urgent ? "Publier en urgence" : "Publier ma demande"}
          </button>
          <p className="text-center text-xs text-slate-400">
            Votre ville vérifiée est utilisée pour afficher votre demande aux jobeurs de la zone.
          </p>
        </div>
      ) : loading ? (
        <SkeletonList count={4} />
      ) : tab === "active" ? (
        active.length === 0 ? (
          <Empty
            icon={ClipboardList}
            tone="client"
            title="Aucune demande en cours"
            text="Publiez une demande pour recevoir des propositions de jobeurs."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {active.map((o) => (
              <OfferCard key={o.id} offer={o} onChanged={() => { load(); refresh(); }} />
            ))}
          </div>
        )
      ) : done.length === 0 ? (
        <Empty icon={CheckCircle2} title="Aucune demande terminée" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {done.map((o) => (
              <div key={o.id} className="soft-card flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <CategoryTile category={o.category} tone="neutral" size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{o.title}</p>
                    <p className="text-xs text-slate-400">
                      {new Date(o.createdAt).toLocaleDateString("fr-FR")} · {o.budget ? `${o.budget} €` : "Budget libre"}
                    </p>
                  </div>
                </div>
                <Badge tone={o.status === "completed" ? "gray" : "red"}>
                  {o.status === "completed" ? "Terminée" : "Annulée"}
                </Badge>
              </div>
            ))}
          </div>
          <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-slate-500">
            <Lightbulb size={15} className="text-artisan-600" />
            Après une prestation, pensez à noter le jobeur depuis son profil.
          </p>
        </div>
      )}
    </div>
  );
}
