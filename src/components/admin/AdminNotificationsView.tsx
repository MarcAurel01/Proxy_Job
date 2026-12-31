"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Briefcase,
  CheckCheck,
  Flag,
  Loader2,
  MessageSquareHeart,
  RefreshCw,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { adminFetch } from "@/lib/admin-client";

export type AdminNotifCategory = "users" | "reports" | "feedback" | "offers" | "audit";

export interface AdminNotificationItem {
  id: string;
  category: AdminNotifCategory;
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  createdAt: string;
  unread: boolean;
  targetTab: "users" | "reports" | "feedback" | "offers" | "audit";
}

interface AdminNotificationsResponse {
  unreadCount: number;
  lastNotifReadAt: string | null;
  summary: {
    signups24h: number;
    signups7d: number;
    signups30d: number;
    pendingReports: number;
    pendingFeedback: number;
    newBugs: number;
    openOffers: number;
    disputedOffers: number;
  };
  items: AdminNotificationItem[];
}

const CAT_META: Record<
  AdminNotifCategory,
  { label: string; icon: typeof Bell; cls: string }
> = {
  users: { label: "Inscriptions", icon: UserPlus, cls: "bg-emerald-50 text-emerald-700" },
  reports: { label: "Signalements", icon: Flag, cls: "bg-rose-50 text-rose-700" },
  feedback: { label: "Avis & bugs", icon: MessageSquareHeart, cls: "bg-amber-50 text-amber-800" },
  offers: { label: "Prestations", icon: Briefcase, cls: "bg-client-50 text-client-700" },
  audit: { label: "Audit Admin", icon: ShieldAlert, cls: "bg-slate-100 text-slate-700" },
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

export function AdminNotificationsView({
  onNavigateTab,
  onUnreadChange,
}: {
  onNavigateTab: (tab: "users" | "reports" | "feedback" | "offers" | "audit") => void;
  onUnreadChange?: (count: number) => void;
}) {
  const [data, setData] = useState<AdminNotificationsResponse | null>(null);
  const [category, setCategory] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (category) sp.set("category", category);
      const res = await adminFetch<AdminNotificationsResponse>(
        `/api/admin/notifications?${sp.toString()}`
      );
      setData(res);
      onUnreadChange?.(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les alertes.");
    } finally {
      setLoading(false);
    }
  }, [category, onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleMarkAllRead() {
    setMarking(true);
    setError(null);
    try {
      await adminFetch("/api/admin/notifications", { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de marquer comme lu.");
    } finally {
      setMarking(false);
    }
  }

  const s = data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Notifications &amp; alertes plateforme
          </h1>
          <p className="text-xs text-slate-500">
            Suivi centralisé des inscriptions, signalements, bugs, avis et actions critiques.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={marking || !data || data.unreadCount === 0}
            onClick={() => void handleMarkAllRead()}
            className="pj-btn min-h-10 rounded-2xl bg-client-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-client-700 disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Tout marquer lu
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="pj-btn min-h-10 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>
      </div>

      {/* Synthèse périodique des inscrits et alertes */}
      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigateTab("users")}
            className="soft-card-hover p-4 text-left"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-500">Inscrits récents</p>
            <p className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">
              +{s.signups24h}{" "}
              <span className="text-xs font-semibold text-slate-500">/ 24h</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              7j : <strong>+{s.signups7d}</strong> · 30j : <strong>+{s.signups30d}</strong>
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("reports")}
            className="soft-card-hover p-4 text-left"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-500">Signalements actifs</p>
            <p className="mt-1 font-display text-xl font-bold text-rose-700 tabular-nums">
              {s.pendingReports}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">Dossiers en attente</p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("feedback")}
            className="soft-card-hover p-4 text-left"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-500">Avis &amp; bugs</p>
            <p className="mt-1 font-display text-xl font-bold text-amber-700 tabular-nums">
              {s.pendingFeedback}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              Dont <strong>{s.newBugs}</strong> bug(s) à traiter
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("offers")}
            className="soft-card-hover p-4 text-left"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-500">Missions actives</p>
            <p className="mt-1 font-display text-xl font-bold text-client-700 tabular-nums">
              {s.openOffers}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
              Litiges : <strong>{s.disputedOffers}</strong>
            </p>
          </button>
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { key: "", label: "Toutes" },
          { key: "users", label: "Inscriptions" },
          { key: "reports", label: "Signalements" },
          { key: "feedback", label: "Avis & bugs" },
          { key: "offers", label: "Prestations" },
          { key: "audit", label: "Audit Admin" },
        ].map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => setCategory(f.key)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              category === f.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Chargement des alertes…
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Bell className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
          <p className="mt-2 font-display text-sm font-bold text-slate-800">
            Aucune notification pour le moment
          </p>
        </div>
      ) : (
        <div className="soft-card divide-y divide-slate-100 overflow-hidden">
          {data.items.map((item) => {
            const meta = CAT_META[item.category];
            const Icon = meta.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab(item.targetTab)}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 sm:px-5 ${
                  item.unread ? "bg-client-50/35" : "bg-white"
                }`}
              >
                <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.cls}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-sm font-bold text-slate-900">
                      {item.title}
                      {item.unread && (
                        <span className="ml-2 inline-block h-2 w-2 rounded-full bg-rose-500 align-middle" />
                      )}
                    </p>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {formatDateFr(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{item.detail}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
