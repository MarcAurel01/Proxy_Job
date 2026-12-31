"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bug,
  Lightbulb,
  Loader2,
  MessageSquareHeart,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { adminFetch, type AdminSessionProfile } from "@/lib/admin-client";

interface FeedbackItem {
  id: string;
  userId: string;
  userName: string;
  userProxyjobId: string | null;
  kind: "avis" | "recommandation" | "bug";
  rating: number | null;
  title: string;
  message: string;
  page: string | null;
  deviceInfo: string | null;
  status: "nouveau" | "en_examen" | "planifie" | "resolu" | "archive";
  internalNote: string;
  createdAt: string;
  updatedAt: string | null;
}

interface FeedbackStats {
  total: number;
  nouveaux: number;
  bugs: number;
  recommandations: number;
  avis: number;
  avgRating: number | null;
}

const KIND_META: Record<FeedbackItem["kind"], { label: string; cls: string; icon: typeof Star }> = {
  avis: { label: "Avis", cls: "bg-client-50 text-client-700 border-client-200", icon: Star },
  recommandation: {
    label: "Recommandation",
    cls: "bg-artisan-50 text-amber-900 border-artisan-300",
    icon: Lightbulb,
  },
  bug: { label: "Bug", cls: "bg-rose-50 text-rose-700 border-rose-200", icon: Bug },
};

const STATUS_META: Record<FeedbackItem["status"], { label: string; cls: string }> = {
  nouveau: { label: "Nouveau", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  en_examen: { label: "En examen", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  planifie: { label: "Planifié", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  resolu: { label: "Résolu", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  archive: { label: "Archivé", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

function formatDateFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminFeedbackView({ profile }: { profile: AdminSessionProfile }) {
  const canResolve = profile.permissions.includes("reports.resolve");

  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [stats, setStats] = useState<FeedbackStats>({
    total: 0,
    nouveaux: 0,
    bugs: 0,
    recommandations: 0,
    avis: 0,
    avgRating: null,
  });
  const [kindFilter, setKindFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<{
    item: FeedbackItem;
    nextStatus: FeedbackItem["status"];
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (kindFilter) sp.set("kind", kindFilter);
      if (statusFilter) sp.set("status", statusFilter);
      if (query.trim()) sp.set("q", query.trim());
      const res = await adminFetch<{ ok: true; stats: FeedbackStats; items: FeedbackItem[] }>(
        `/api/admin/feedback?${sp.toString()}`
      );
      setStats(res.stats);
      setItems(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement des avis et bugs.");
    } finally {
      setLoading(false);
    }
  }, [kindFilter, statusFilter, query]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Avis, recommandations &amp; bugs
          </h1>
          <p className="text-xs text-slate-500">
            Retours envoyés directement depuis Paramètres &gt; Avis et recommandations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="soft-card p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Note moyenne</p>
          <p className="mt-1.5 flex items-center gap-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {stats.avgRating !== null ? stats.avgRating.toFixed(1) : "—"}
            <Star className="h-5 w-5 fill-artisan-500 text-artisan-500" aria-hidden="true" />
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{stats.avis} avis reçus</p>
        </div>
        <div className="soft-card p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Nouveaux</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {stats.nouveaux}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Sur {stats.total} retours</p>
        </div>
        <div className="soft-card p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Bugs signalés</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-rose-700 tabular-nums">
            {stats.bugs}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">À examiner en priorité</p>
        </div>
        <div className="soft-card p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Recommandations</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-client-700 tabular-nums">
            {stats.recommandations}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Idées d&apos;évolution</p>
        </div>
      </div>

      {/* Filtres */}
      <div className="soft-card flex flex-wrap items-center gap-2.5 p-3.5">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par titre, membre ou PJ-XXXXXXXX…"
            className="min-h-10 w-full rounded-2xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:bg-white"
          />
        </div>
        <select
          aria-label="Filtrer par type"
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="min-h-10 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="">Tous les types</option>
          <option value="avis">Avis</option>
          <option value="recommandation">Recommandations</option>
          <option value="bug">Bugs</option>
        </select>
        <select
          aria-label="Filtrer par statut"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-10 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700"
        >
          <option value="">Tous les statuts</option>
          {(Object.keys(STATUS_META) as FeedbackItem["status"][]).map((st) => (
            <option key={st} value={st}>
              {STATUS_META[st].label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Chargement des retours…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <MessageSquareHeart className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
          <p className="mt-2 font-display text-sm font-bold text-slate-800">
            Aucun retour trouvé
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Les avis, idées et bugs envoyés depuis Paramètres apparaîtront ici.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const kMeta = KIND_META[item.kind];
            const KindIcon = kMeta.icon;
            const sMeta = STATUS_META[item.status] ?? STATUS_META.nouveau;
            const draft = noteDrafts[item.id] ?? item.internalNote ?? "";

            return (
              <article key={item.id} className="soft-card space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${kMeta.cls}`}
                      >
                        <KindIcon className="h-3 w-3" aria-hidden="true" />
                        {kMeta.label}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sMeta.cls}`}>
                        {sMeta.label}
                      </span>
                      {item.rating !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-artisan-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 tabular-nums">
                          <Star className="h-3 w-3 fill-artisan-500 text-artisan-500" />
                          {item.rating}/5
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-base font-bold text-slate-900">{item.title}</h2>
                    <p className="text-xs text-slate-500">
                      Par <strong className="text-slate-700">{item.userName}</strong> ·{" "}
                      {formatDateFr(item.createdAt)}
                      {item.page ? ` · Page : ${item.page}` : ""}
                      {item.deviceInfo ? ` · ${item.deviceInfo}` : ""}
                    </p>
                  </div>
                  {item.userProxyjobId && (
                    <ProxyJobIdBadge proxyjobId={item.userProxyjobId} />
                  )}
                </div>

                <p className="rounded-2xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                  {item.message}
                </p>

                {canResolve && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={draft}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Note interne d'équipe (non visible par l'utilisateur)…"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(["en_examen", "planifie", "resolu", "archive"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={item.status === st}
                          onClick={() => setConfirmAction({ item, nextStatus: st })}
                          className={`rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                            st === "resolu"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Marquer : {STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {confirmAction && (
        <AdminConfirmDialog
          open={Boolean(confirmAction)}
          title={`Passer en « ${STATUS_META[confirmAction.nextStatus].label} »`}
          description={`Met à jour le suivi de "${confirmAction.item.title}" et journalise la décision dans l'audit.`}
          confirmLabel="Enregistrer"
          onCancel={() => setConfirmAction(null)}
          onConfirm={async ({ reason }) => {
            await adminFetch("/api/admin/feedback", {
              method: "POST",
              body: JSON.stringify({
                feedbackId: confirmAction.item.id,
                status: confirmAction.nextStatus,
                internalNote: noteDrafts[confirmAction.item.id] ?? confirmAction.item.internalNote,
                reason,
              }),
            });
            setConfirmAction(null);
            await load();
          }}
        />
      )}
    </div>
  );
}
