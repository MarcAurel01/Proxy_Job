"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Briefcase,
  CheckCircle2,
  Coins,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import { adminFetch, formatMoneyAmount, type AdminSessionProfile } from "@/lib/admin-client";

interface DashboardResponse {
  rangeDays: number;
  generatedAtIso: string;
  metrics: {
    totalUsers: number;
    clientsCount: number;
    artisansCount: number;
    multiRoleCount: number;
    newToday: number;
    newThisWeek: number;
    newThisMonth: number;
    activeUsers: number;
    suspendedUsers: number;
    bannedUsers: number;
    totalOffers: number;
    openOffers: number;
    inProgressOffers: number;
    pendingValidationOffers: number;
    completedOffers: number;
    cancelledOffers: number;
    totalReports: number;
    pendingReports: number;
    revenueByCurrency: Record<string, number> | null;
  };
  timeline: Array<{
    date: string;
    signups: number;
    offers: number;
    completedOffers: number;
    reports: number;
  }>;
}

export function AdminDashboardView({
  profile,
  onNavigateTab,
}: {
  profile: AdminSessionProfile;
  onNavigateTab: (tab: "users" | "reports" | "offers" | "finance") => void;
}) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selectedDays: 7 | 30 | 90) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<DashboardResponse>(`/api/admin/dashboard?days=${selectedDays}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors du chargement des indicateurs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const m = data?.metrics;
  const maxTimelineVal =
    data?.timeline.reduce((acc, p) => Math.max(acc, p.signups, p.offers, p.reports), 1) ?? 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold text-slate-900">
            Vue d&apos;ensemble de la plateforme
          </h1>
          <p className="text-xs text-slate-500">
            Données temps réel Firestore — rôle actif :{" "}
            <strong className="text-client-700">{profile.role}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={`min-h-11 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  days === d ? "bg-client-600 text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {d}j
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(days)}
            aria-label="Actualiser le tableau de bord"
            className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div role="status" aria-label="Chargement des indicateurs" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="pj-skeleton h-28 rounded-3xl" />
          ))}
        </div>
      ) : m ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => onNavigateTab("users")}
              className="soft-card-hover p-4 text-left"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>UTILISATEURS TOTAUX</span>
                <Users className="h-4 w-4 text-client-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-slate-900">
                {m.totalUsers.toLocaleString("fr-FR")}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Clients : <strong>{m.clientsCount}</strong> • Jobeurs : <strong>{m.artisansCount}</strong> • Multi :{" "}
                <strong>{m.multiRoleCount}</strong>
              </p>
            </button>

            <div className="soft-card p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>NOUVEAUX INSCRITS</span>
                <Activity className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-slate-900">
                +{m.newThisMonth} <span className="text-xs font-semibold text-slate-500">/ 30j</span>
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Aujourd&apos;hui : <strong>+{m.newToday}</strong> • 7j : <strong>+{m.newThisWeek}</strong>
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab("offers")}
              className="soft-card-hover p-4 text-left"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>PRESTATIONS & DEMANDES</span>
                <Briefcase className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-slate-900">
                {m.totalOffers.toLocaleString("fr-FR")}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                En cours : <strong>{m.inProgressOffers + m.pendingValidationOffers}</strong> • Terminées :{" "}
                <strong className="text-emerald-700">{m.completedOffers}</strong>
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("reports")}
              className="soft-card-hover p-4 text-left"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>SIGNALEMENTS EN ATTENTE</span>
                <AlertOctagon className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-extrabold text-rose-700">
                {m.pendingReports}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Total dossiers : <strong>{m.totalReports}</strong>
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="soft-card flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-bold uppercase text-slate-500">Comptes actifs</p>
                <p className="mt-1 font-display text-xl font-extrabold text-emerald-700">
                  {m.activeUsers}
                </p>
              </div>
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            </div>

            <div className="soft-card flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-bold uppercase text-slate-500">Suspendus / Bannis</p>
                <p className="mt-1 font-display text-xl font-extrabold text-rose-700">
                  {m.suspendedUsers} <span className="text-xs font-semibold text-slate-400">({m.bannedUsers} bannis)</span>
                </p>
              </div>
              <ShieldAlert className="h-6 w-6 text-rose-600" />
            </div>

            {profile.permissions.includes("finance.read") ? (
              <button
                type="button"
                onClick={() => onNavigateTab("finance")}
                className="soft-card-hover flex min-h-11 items-center justify-between p-4 text-left"
              >
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">Revenus plateforme</p>
                  <p className="mt-1 font-display text-lg font-extrabold text-slate-900">
                    {m.revenueByCurrency
                      ? formatMoneyAmount(m.revenueByCurrency.XOF ?? 0, "XOF")
                      : "Accès restreint"}
                  </p>
                </div>
                <Coins className="h-6 w-6 text-client-600" />
              </button>
            ) : (
              <div className="soft-card flex items-center justify-between p-4 text-left">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">Revenus plateforme</p>
                  <p className="mt-1 font-display text-sm font-bold text-slate-500">
                    Accès réservé Finance
                  </p>
                </div>
                <Coins className="h-6 w-6 text-slate-400" />
              </div>
            )}
          </div>

          <div className="soft-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Évolution sur les {days} derniers jours
              </h3>
              <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-client-600" /> Inscriptions
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Demandes
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Signalements
                </span>
              </div>
            </div>

            <div className="flex h-36 items-end gap-1 overflow-x-auto pb-1">
              {data?.timeline.map((pt) => {
                const signupH = Math.max(4, Math.round((pt.signups / maxTimelineVal) * 100));
                const offerH = Math.max(4, Math.round((pt.offers / maxTimelineVal) * 100));
                const reportH = Math.max(2, Math.round((pt.reports / maxTimelineVal) * 100));
                return (
                  <div
                    key={pt.date}
                    title={`${pt.date} : ${pt.signups} inscrits, ${pt.offers} demandes, ${pt.reports} signalements`}
                    className="flex min-w-[0.875rem] flex-1 flex-col items-center gap-1"
                  >
                    <div className="flex h-28 w-full items-end justify-center gap-0.5">
                      <div
                        style={{ height: `${pt.signups > 0 ? signupH : 4}%` }}
                        className="w-1.5 rounded-t bg-client-600/85"
                      />
                      <div
                        style={{ height: `${pt.offers > 0 ? offerH : 4}%` }}
                        className="w-1.5 rounded-t bg-amber-500/85"
                      />
                      {pt.reports > 0 && (
                        <div
                          style={{ height: `${reportH}%` }}
                          className="w-1.5 rounded-t bg-rose-500"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
