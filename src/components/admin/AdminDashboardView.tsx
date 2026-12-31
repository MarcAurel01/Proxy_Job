"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Coins,
  LineChart,
  MessageSquareHeart,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { adminFetch, formatMoneyAmount, type AdminSessionProfile } from "@/lib/admin-client";

type PeriodUnit = "day" | "month" | "year";
type ChartSeriesKey = "signups" | "offers" | "completedOffers" | "reports";

interface TimelinePoint {
  date: string;
  label?: string;
  fullLabel?: string;
  signups: number;
  offers: number;
  completedOffers: number;
  reports: number;
}

interface DashboardResponse {
  rangeDays: number;
  isAllTime?: boolean;
  periodLabel?: string;
  granularity?: "day" | "week" | "month" | "quarter" | "year";
  truncated?: boolean;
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
    totalFeedback?: number;
    pendingFeedback?: number;
    bugsFeedback?: number;
    revenueByCurrency: Record<string, number> | null;
  };
  periodTotals?: Record<ChartSeriesKey, number>;
  deltasPct?: Record<ChartSeriesKey, number | null> | null;
  timeline: TimelinePoint[];
}

type PeriodQuery =
  | { kind: "days"; days: number; label: string }
  | { kind: "custom"; value: number; unit: PeriodUnit }
  | { kind: "all" };

const PRESET_PERIODS: ReadonlyArray<{ id: string; label: string; query: PeriodQuery }> = [
  { id: "7d", label: "7j", query: { kind: "days", days: 7, label: "7 derniers jours" } },
  { id: "30d", label: "30j", query: { kind: "days", days: 30, label: "30 derniers jours" } },
  { id: "90d", label: "90j", query: { kind: "days", days: 90, label: "90 derniers jours" } },
  { id: "1y", label: "1 an", query: { kind: "custom", value: 1, unit: "year" } },
  { id: "18m", label: "18 mois", query: { kind: "custom", value: 18, unit: "month" } },
  { id: "5y", label: "5 ans", query: { kind: "custom", value: 5, unit: "year" } },
  { id: "10y", label: "10 ans", query: { kind: "custom", value: 10, unit: "year" } },
  { id: "all", label: "Tout", query: { kind: "all" } },
];

const GRANULARITY_LABELS: Record<string, string> = {
  day: "par jour",
  week: "par semaine",
  month: "par mois",
  quarter: "par trimestre",
  year: "par année",
};

const SERIES_META: ReadonlyArray<{
  key: ChartSeriesKey;
  label: string;
  color: string;
  dotCls: string;
  barCls: string;
}> = [
  { key: "signups", label: "Inscriptions", color: "#2563eb", dotCls: "bg-client-600", barCls: "bg-client-600" },
  { key: "offers", label: "Demandes", color: "#d97706", dotCls: "bg-amber-500", barCls: "bg-amber-500" },
  {
    key: "completedOffers",
    label: "Terminées",
    color: "#059669",
    dotCls: "bg-emerald-600",
    barCls: "bg-emerald-600",
  },
  { key: "reports", label: "Signalements", color: "#e11d48", dotCls: "bg-rose-600", barCls: "bg-rose-500" },
];

function buildQueryString(q: PeriodQuery): string {
  if (q.kind === "all") return "period=all";
  if (q.kind === "custom") return `value=${encodeURIComponent(q.value)}&unit=${encodeURIComponent(q.unit)}`;
  return `days=${encodeURIComponent(q.days)}`;
}

function DeltaPill({ delta }: { delta?: number | null }) {
  if (delta === undefined || delta === null) return null;
  if (delta === 0) {
    return (
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
        0 %
      </span>
    );
  }
  const positive = delta > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
        positive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? `+${delta} %` : `${delta} %`}
    </span>
  );
}

export function AdminDashboardView({
  profile,
  onNavigateTab,
}: {
  profile: AdminSessionProfile;
  onNavigateTab: (tab: "users" | "reports" | "offers" | "finance" | "feedback") => void;
}) {
  const [activePreset, setActivePreset] = useState<string>("30d");
  const [periodQuery, setPeriodQuery] = useState<PeriodQuery>({
    kind: "days",
    days: 30,
    label: "30 derniers jours",
  });
  const [customVal, setCustomVal] = useState("18");
  const [customUnit, setCustomUnit] = useState<PeriodUnit>("month");
  const [chartType, setChartType] = useState<"line" | "bar">("line");
  const [visibleSeries, setVisibleSeries] = useState<Record<ChartSeriesKey, boolean>>({
    signups: true,
    offers: true,
    completedOffers: true,
    reports: true,
  });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (q: PeriodQuery) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<DashboardResponse>(
        `/api/admin/dashboard?${buildQueryString(q)}`
      );
      setData(res);
      setHoveredIdx(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors du chargement des indicateurs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(periodQuery);
  }, [periodQuery, load]);

  function applyCustomPeriod(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Math.round(Number(customVal));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1000) {
      setError("Saisissez une durée valide entre 1 et 1000.");
      return;
    }
    setActivePreset("custom");
    setPeriodQuery({ kind: "custom", value: parsed, unit: customUnit });
  }

  function toggleSeries(key: ChartSeriesKey) {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  }

  const m = data?.metrics;
  const timeline = useMemo(() => data?.timeline ?? [], [data]);
  const activeSeriesList = SERIES_META.filter((s) => visibleSeries[s.key]);

  const maxVal = useMemo(() => {
    let max = 1;
    for (const pt of timeline) {
      for (const s of activeSeriesList) {
        if (pt[s.key] > max) max = pt[s.key];
      }
    }
    // Arrondi propre au palier supérieur divisible par 4
    if (max <= 4) return 4;
    const step = Math.ceil(max / 4);
    return step * 4;
  }, [timeline, activeSeriesList]);

  const yTicks = [maxVal, Math.round(maxVal * 0.75), Math.round(maxVal * 0.5), Math.round(maxVal * 0.25), 0];

  const hoveredPoint =
    hoveredIdx !== null && timeline[hoveredIdx] ? timeline[hoveredIdx] : null;

  // Dimensions logiques du graphique SVG responsive
  const W = 760;
  const H = 220;
  const PAD_L = 36;
  const PAD_R = 16;
  const PAD_T = 14;
  const PAD_B = 28;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const getX = (i: number) =>
    timeline.length <= 1 ? PAD_L + plotW / 2 : PAD_L + (i / (timeline.length - 1)) * plotW;
  const getY = (val: number) => PAD_T + plotH - (val / maxVal) * plotH;

  const labelStep = Math.max(1, Math.ceil(timeline.length / 8));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Vue d&apos;ensemble de la plateforme
          </h1>
          <p className="text-xs text-slate-500">
            Données temps réel Firestore — rôle actif :{" "}
            <strong className="text-client-700">{profile.role}</strong>
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void load(periodQuery)}
          aria-label="Actualiser le tableau de bord"
          className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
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
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>UTILISATEURS TOTAUX</span>
                <Users className="h-4 w-4 text-client-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
                {m.totalUsers.toLocaleString("fr-FR")}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Clients : <strong>{m.clientsCount}</strong> • Jobeurs : <strong>{m.artisansCount}</strong> • Multi :{" "}
                <strong>{m.multiRoleCount}</strong>
              </p>
            </button>

            <div className="soft-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>NOUVEAUX INSCRITS</span>
                <Activity className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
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
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>PRESTATIONS & DEMANDES</span>
                <Briefcase className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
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
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>SIGNALEMENTS EN ATTENTE</span>
                <AlertOctagon className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-rose-700 tabular-nums">
                {m.pendingReports}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Total dossiers : <strong>{m.totalReports}</strong>
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="soft-card flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Comptes actifs</p>
                <p className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">
                  {m.activeUsers}
                </p>
              </div>
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            </div>

            <div className="soft-card flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Suspendus / Bannis</p>
                <p className="mt-1 font-display text-xl font-bold text-rose-700 tabular-nums">
                  {m.suspendedUsers}{" "}
                  <span className="text-xs font-semibold text-slate-400">({m.bannedUsers} bannis)</span>
                </p>
              </div>
              <ShieldAlert className="h-6 w-6 text-rose-600" />
            </div>

            {profile.permissions.includes("reports.read") && (
              <button
                type="button"
                onClick={() => onNavigateTab("feedback")}
                className="soft-card-hover flex items-center justify-between p-4 text-left"
              >
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">Avis &amp; bugs</p>
                  <p className="mt-1 font-display text-xl font-bold text-client-700 tabular-nums">
                    {m.pendingFeedback ?? 0}{" "}
                    <span className="text-xs font-semibold text-rose-600">
                      ({m.bugsFeedback ?? 0} bugs)
                    </span>
                  </p>
                </div>
                <MessageSquareHeart className="h-6 w-6 text-client-600" />
              </button>
            )}

            {profile.permissions.includes("finance.read") ? (
              <button
                type="button"
                onClick={() => onNavigateTab("finance")}
                className="soft-card-hover flex min-h-11 items-center justify-between p-4 text-left"
              >
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">Revenus plateforme</p>
                  <p className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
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
                  <p className="text-xs font-semibold uppercase text-slate-500">Revenus plateforme</p>
                  <p className="mt-1 font-display text-sm font-bold text-slate-500">
                    Accès réservé Finance
                  </p>
                </div>
                <Coins className="h-6 w-6 text-slate-400" />
              </div>
            )}
          </div>

          {/* ── Graphe d'évolution périodique illimité & détaillé ── */}
          <section className="soft-card space-y-4 p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Évolution : {data?.periodLabel ?? `${data?.rangeDays ?? 30} derniers jours`}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Regroupement automatique{" "}
                  <strong>{GRANULARITY_LABELS[data?.granularity ?? "day"] ?? "par jour"}</strong>{" "}
                  ({timeline.length} points)
                  {data?.truncated && (
                    <span className="ml-2 text-amber-700 font-semibold">
                      · plafond de lecture atteint (5 000 docs)
                    </span>
                  )}
                </p>
              </div>

              <div className="inline-flex self-start rounded-2xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  aria-pressed={chartType === "line"}
                  onClick={() => setChartType("line")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    chartType === "line" ? "bg-white text-client-700 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <LineChart className="h-3.5 w-3.5" /> Courbes
                </button>
                <button
                  type="button"
                  aria-pressed={chartType === "bar"}
                  onClick={() => setChartType("bar")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    chartType === "bar" ? "bg-white text-client-700 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" /> Barres
                </button>
              </div>
            </div>

            {/* Raccourcis + Barre personnalisée illimitée */}
            <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PERIODS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={activePreset === preset.id}
                    onClick={() => {
                      setActivePreset(preset.id);
                      setPeriodQuery(preset.query);
                    }}
                    className={`min-h-9 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activePreset === preset.id
                        ? "bg-client-600 text-white shadow-xs"
                        : "bg-white text-slate-700 ring-1 ring-slate-200/80 hover:bg-slate-100"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <form onSubmit={applyCustomPeriod} className="flex flex-wrap items-center gap-1.5">
                <label htmlFor="dash-custom-val" className="text-[11px] font-semibold text-slate-600">
                  Personnalisé :
                </label>
                <input
                  id="dash-custom-val"
                  type="number"
                  min={1}
                  max={1000}
                  value={customVal}
                  onChange={(e) => setCustomVal(e.target.value)}
                  className="min-h-9 w-20 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 tabular-nums"
                />
                <select
                  aria-label="Unité de période"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value as PeriodUnit)}
                  className="min-h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                >
                  <option value="day">jours</option>
                  <option value="month">mois</option>
                  <option value="year">ans</option>
                </select>
                <button
                  type="submit"
                  className="min-h-9 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  Appliquer
                </button>
              </form>
            </div>

            {/* Synthèse chiffrée de la période + filtres de séries */}
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {SERIES_META.map((s) => {
                const enabled = visibleSeries[s.key];
                const total = data?.periodTotals?.[s.key] ?? 0;
                const delta = data?.deltasPct?.[s.key] ?? null;
                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => toggleSeries(s.key)}
                    className={`rounded-2xl border p-3 text-left transition-colors ${
                      enabled
                        ? "border-slate-200 bg-white shadow-2xs"
                        : "border-slate-100 bg-slate-50 opacity-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                        <span className={`h-2.5 w-2.5 rounded-full ${s.dotCls}`} />
                        {s.label}
                      </span>
                      <DeltaPill delta={delta} />
                    </div>
                    <p className="mt-1 font-display text-lg font-bold text-slate-900 tabular-nums">
                      {total.toLocaleString("fr-FR")}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Zone détail du point sélectionné */}
            <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
              {hoveredPoint ? (
                <>
                  <strong className="text-slate-900">
                    {hoveredPoint.fullLabel ?? hoveredPoint.date}
                  </strong>
                  {activeSeriesList.map((s) => (
                    <span key={s.key} className="inline-flex items-center gap-1 tabular-nums">
                      <span className={`h-2 w-2 rounded-full ${s.dotCls}`} />
                      {s.label} : <strong className="text-slate-900">{hoveredPoint[s.key]}</strong>
                    </span>
                  ))}
                </>
              ) : (
                <span>Survolez ou touchez un point du graphique pour afficher le détail exact.</span>
              )}
            </div>

            {/* Rendu SVG responsive */}
            {timeline.length > 0 && (
              <div className="w-full overflow-x-auto">
                {chartType === "line" ? (
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="h-60 w-full min-w-[540px] select-none"
                    role="img"
                    aria-label="Graphique d'évolution des indicateurs ProxyJob"
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {/* Grille Y + graduations */}
                    {yTicks.map((tick) => {
                      const y = getY(tick);
                      return (
                        <g key={tick}>
                          <line
                            x1={PAD_L}
                            y1={y}
                            x2={W - PAD_R}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={tick === 0 ? undefined : "3 3"}
                          />
                          <text
                            x={PAD_L - 8}
                            y={y + 4}
                            textAnchor="end"
                            fontSize="10"
                            fill="#64748b"
                          >
                            {tick}
                          </text>
                        </g>
                      );
                    })}

                    {/* Ligne verticale survol */}
                    {hoveredIdx !== null && (
                      <line
                        x1={getX(hoveredIdx)}
                        y1={PAD_T}
                        x2={getX(hoveredIdx)}
                        y2={PAD_T + plotH}
                        stroke="#94a3b8"
                        strokeDasharray="2 2"
                      />
                    )}

                    {/* Séries en courbes */}
                    {activeSeriesList.map((s) => {
                      const pts = timeline.map((pt, i) => `${getX(i)},${getY(pt[s.key])}`).join(" ");
                      return (
                        <g key={s.key}>
                          <polyline
                            fill="none"
                            stroke={s.color}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={pts}
                          />
                          {timeline.length <= 45 &&
                            timeline.map((pt, i) => (
                              <circle
                                key={`${s.key}-${pt.date}`}
                                cx={getX(i)}
                                cy={getY(pt[s.key])}
                                r={hoveredIdx === i ? 4.5 : 2.5}
                                fill="#ffffff"
                                stroke={s.color}
                                strokeWidth="2"
                              />
                            ))}
                        </g>
                      );
                    })}

                    {/* Zones de survol / clic */}
                    {timeline.map((pt, i) => {
                      const x = getX(i);
                      const colW = timeline.length <= 1 ? plotW : plotW / (timeline.length - 1);
                      return (
                        <g key={`hit-${pt.date}`}>
                          <rect
                            x={Math.max(PAD_L, x - colW / 2)}
                            y={PAD_T}
                            width={colW}
                            height={plotH}
                            fill="transparent"
                            onMouseEnter={() => setHoveredIdx(i)}
                            onClick={() => setHoveredIdx(i)}
                            style={{ cursor: "pointer" }}
                          />
                          {(i % labelStep === 0 || i === timeline.length - 1) && (
                            <text
                              x={x}
                              y={H - 8}
                              textAnchor="middle"
                              fontSize="10"
                              fill="#64748b"
                            >
                              {pt.label ?? pt.date.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="flex h-52 min-w-[540px] items-end gap-1 border-b border-slate-200 px-2 pb-1">
                    {timeline.map((pt, i) => (
                      <button
                        key={pt.date}
                        type="button"
                        onMouseEnter={() => setHoveredIdx(i)}
                        onClick={() => setHoveredIdx(i)}
                        title={`${pt.fullLabel ?? pt.date} — ${activeSeriesList
                          .map((s) => `${s.label}: ${pt[s.key]}`)
                          .join(", ")}`}
                        className={`flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-t px-0.5 transition-colors ${
                          hoveredIdx === i ? "bg-slate-100" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex h-40 w-full items-end justify-center gap-0.5">
                          {activeSeriesList.map((s) => {
                            const hPct =
                              pt[s.key] > 0 ? Math.max(5, Math.round((pt[s.key] / maxVal) * 100)) : 0;
                            return (
                              <span
                                key={s.key}
                                style={{ height: `${hPct}%` }}
                                className={`w-full max-w-2.5 rounded-t ${s.barCls}`}
                              />
                            );
                          })}
                        </div>
                        <span className="h-4 truncate text-[9px] text-slate-500">
                          {i % labelStep === 0 || i === timeline.length - 1
                            ? pt.label ?? pt.date.slice(5)
                            : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
