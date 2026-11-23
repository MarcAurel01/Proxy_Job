"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferCard } from "@/components/cards";
import { Empty, Spinner, Badge } from "@/components/ui";
import { PhotoPicker } from "@/components/PhotoPicker";
import { api } from "@/lib/api-client";
import { AUTRES, CATEGORIES, emojiFor } from "@/lib/constants";
import { getStoredLocation } from "@/lib/location";
import type { OfferItem } from "@/lib/types";
import { Zap, CheckCircle2 } from "lucide-react";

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

  const load = useCallback(async () => {
    const res = await api<{ offers: OfferItem[] }>("/api/offers?mine=1");
    setOffers(res.offers);
    setLoading(false);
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
    setBusy(true);
    try {
      const { lat, lng } = getStoredLocation();
      await api("/api/offers", {
        method: "POST",
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          category: resolvedCategory,
          budget: form.budget ? Number(form.budget) : null,
          urgent: form.urgent,
          imageUrl: form.imageUrl,
          lat,
          lng,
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
    "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-client-500 focus:ring-2 focus:ring-client-100";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 rounded-2xl bg-gray-100 p-1">
        {(
          [
            ["active", "En cours"],
            ["done", "Terminées"],
            ["new", "Nouvelle"],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            onClick={() => setTab(val)}
            className={`rounded-xl py-2.5 text-sm font-bold transition ${
              tab === val ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {saved && (
        <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-bold text-green-700">
          <CheckCircle2 size={16} /> Demande publiée ! Les artisans proches ont été notifiés.
        </div>
      )}

      {tab === "new" ? (
        <div className="space-y-4 rounded-2xl border border-gray-100 bg-white p-4">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Titre de la demande *</label>
            <input
              className={inputCls}
              placeholder="ex. Fuite d&apos;eau sous l&apos;évier"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Catégorie</label>
            <select
              className={inputCls}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
            {form.category === AUTRES && (
              <input
                className={`${inputCls} mt-2`}
                placeholder="Précisez le service recherché (ex. serrurerie, garde d&apos;animaux…)"
                value={form.customCategory}
                onChange={(e) => setForm({ ...form, customCategory: e.target.value })}
              />
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-gray-700">Description détaillée *</label>
            <textarea
              className={inputCls}
              rows={4}
              placeholder="Décrivez précisément votre besoin : surface, matériaux, contraintes…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <p className="mt-1 text-xs text-gray-400">Une description précise attire de meilleures propositions.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-gray-700">Budget (€)</label>
              <input
                className={inputCls}
                type="number"
                placeholder="ex. 150"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1.5 block text-sm font-bold text-gray-700">Photo du besoin (optionnel)</label>
              <PhotoPicker
                value={form.imageUrl}
                onChange={(v) => setForm({ ...form, imageUrl: v })}
                label="Joindre une photo"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-red-100 bg-red-50 px-4 py-3">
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
          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
          <button
            onClick={createOffer}
            disabled={busy}
            className="w-full rounded-2xl bg-client-600 px-6 py-4 font-bold text-white shadow-md transition active:scale-95 disabled:opacity-60"
          >
            {busy ? "Publication…" : form.urgent ? "Publier en urgence 🚨" : "Publier ma demande"}
          </button>
          <p className="text-center text-[11px] text-gray-400">
            Votre position (rayon 25 km) sera utilisée pour trouver les artisans proches.
          </p>
        </div>
      ) : loading ? (
        <Spinner />
      ) : tab === "active" ? (
        active.length === 0 ? (
          <Empty icon="📝" title="Aucune demande en cours" text="Publiez une demande pour recevoir des propositions d&apos;artisans." />
        ) : (
          <div className="space-y-3">
            {active.map((o) => (
              <OfferCard key={o.id} offer={o} onChanged={() => { load(); refresh(); }} />
            ))}
          </div>
        )
      ) : done.length === 0 ? (
        <Empty icon="✅" title="Aucune demande terminée" />
      ) : (
        <div className="space-y-2">
          {done.map((o) => (
            <div key={o.id} className="flex items-center justify-between rounded-xl border border-gray-100 bg-white px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">{emojiFor(o.category)}</span>
                <div>
                  <p className="text-sm font-bold text-gray-900">{o.title}</p>
                  <p className="text-xs text-gray-400">
                    {new Date(o.createdAt).toLocaleDateString("fr-FR")} · {o.budget ? `${o.budget} €` : "Budget libre"}
                  </p>
                </div>
              </div>
              <Badge tone={o.status === "completed" ? "gray" : "red"}>
                {o.status === "completed" ? "Terminée" : "Annulée"}
              </Badge>
            </div>
          ))}
          <p className="pt-2 text-center text-xs text-gray-400">
            💡 Après une prestation, pensez à noter l&apos;artisan depuis son profil.
          </p>
        </div>
      )}
    </div>
  );
}
