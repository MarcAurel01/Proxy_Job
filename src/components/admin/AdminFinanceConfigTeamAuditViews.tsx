"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import {
  AdminApiClientError,
  adminFetch,
  formatMoneyAmount,
  sanitizeAdminDisplayText,
  type AdminSessionProfile,
} from "@/lib/admin-client";
import { ADMIN_ROLES, type AdminPermission, type AdminRole } from "@/lib/admin-security";
import { AdminConfirmDialog } from "./AdminConfirmDialog";

function hasPerm(profile: AdminSessionProfile, perm: AdminPermission): boolean {
  return profile.permissions.includes(perm);
}

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? "").replace(/\r?\n/g, " ");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerCsvDownload(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(sanitizeCsvCell).join(","),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// MODULE 5 : FINANCES
// ---------------------------------------------------------------------------

interface FinanceOverviewData {
  summary: {
    walletsCount: number;
    totalAvailableCredits: number;
    totalSpentCredits: number;
    totalRefundedCredits: number;
    revenueByCurrency: Record<string, number>;
    boostOrdersCount: number;
    payoutRequestsCount: number;
  };
  wallets: Array<{
    uid: string;
    balance: number;
    lifetimePurchased: number;
    lifetimeSpent: number;
    updatedAtIso: string;
  }>;
  transactions: Array<{
    id: string;
    userId: string;
    type: string;
    status: string;
    creditsDelta: number;
    monetaryAmount: number;
    currency: string;
    reason: string;
    createdAtIso: string;
  }>;
  boostOrders: Array<Record<string, unknown> & { id: string }>;
  payoutRequests: Array<Record<string, unknown> & { id: string }>;
}

export function AdminFinanceView({
  profile,
  onRequireReauth,
}: {
  profile: AdminSessionProfile;
  onRequireReauth: () => Promise<void>;
}) {
  const [data, setData] = useState<FinanceOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeListTab, setActiveListTab] = useState<"transactions" | "wallets" | "boosts" | "payouts">(
    "transactions"
  );

  const [targetUid, setTargetUid] = useState("");
  const [operationType, setOperationType] = useState<
    "credit_grant" | "credit_debit" | "credit_purchase" | "boost_payment" | "refund_credit"
  >("credit_grant");
  const [creditsDelta, setCreditsDelta] = useState("10");
  const [monetaryAmount, setMonetaryAmount] = useState("0");
  const [currency, setCurrency] = useState<"XOF" | "EUR" | "USD">("XOF");
  const [referenceTxId, setReferenceTxId] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingPayoutAction, setPendingPayoutAction] = useState<{
    payoutId: string;
    targetUid: string;
    action: "payout_settle" | "payout_reject";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<FinanceOverviewData & { ok: true }>("/api/admin/finance");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les finances.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Gestion financière et crédits
          </h1>
          <p className="text-xs text-slate-500">
            Opérations atomiques journalisées en ajout seul (aucune modification rétroactive).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data?.transactions && data.transactions.length > 0 && (
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  `proxyjob-finance-${new Date().toISOString().slice(0, 10)}.csv`,
                  ["Date", "Type", "Statut", "UID", "Credits", "Montant", "Devise", "Motif"],
                  data.transactions.map((t) => [
                    t.createdAtIso,
                    t.type,
                    t.status,
                    t.userId,
                    t.creditsDelta,
                    t.monetaryAmount,
                    t.currency,
                    t.reason,
                  ])
                )
              }
              className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      {loading && !data ? (
        <div role="status" aria-label="Chargement des finances" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="pj-skeleton h-24 rounded-3xl" />
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="soft-card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Revenus multidevises</p>
            <p className="mt-1 font-display text-xl font-bold text-slate-900">
              {formatMoneyAmount(data.summary.revenueByCurrency.XOF ?? 0, "XOF")}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {formatMoneyAmount(data.summary.revenueByCurrency.EUR ?? 0, "EUR")} •{" "}
              {formatMoneyAmount(data.summary.revenueByCurrency.USD ?? 0, "USD")}
            </p>
          </div>
          <div className="soft-card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Crédits disponibles</p>
            <p className="mt-1 font-display text-xl font-bold text-client-700">
              {data.summary.totalAvailableCredits}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{data.summary.walletsCount} portefeuille(s)</p>
          </div>
          <div className="soft-card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Crédits dépensés / Boosts</p>
            <p className="mt-1 font-display text-xl font-bold text-slate-900">
              {data.summary.totalSpentCredits}{" "}
              <span className="text-xs font-semibold text-slate-500">
                ({data.summary.boostOrdersCount} boosts)
              </span>
            </p>
          </div>
          <div className="soft-card p-4">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Remboursés / Retraits</p>
            <p className="mt-1 font-display text-xl font-bold text-amber-700">
              {data.summary.totalRefundedCredits} cr.
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{data.summary.payoutRequestsCount} demande(s)</p>
          </div>
        </div>
      ) : null}

      {hasPerm(profile, "finance.write") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!targetUid.trim()) {
              setError("Saisissez l'UID utilisateur cible.");
              return;
            }
            setError(null);
            setConfirmOpen(true);
          }}
          className="soft-card space-y-3 p-5"
        >
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-client-600" />
            <h3 className="font-display text-base font-bold text-slate-900">
              Nouvelle opération financière sécurisée
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600">UID utilisateur cible</label>
              <input
                type="text"
                required
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                placeholder="Firebase UID..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Type d&apos;opération</label>
              <select
                value={operationType}
                onChange={(e) => setOperationType(e.target.value as typeof operationType)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="credit_grant">Attribution de crédits</option>
                <option value="credit_debit">Débit de crédits</option>
                <option value="credit_purchase">Achat de crédits enregistré</option>
                <option value="boost_payment">Activation boost</option>
                <option value="refund_credit">Remboursement crédits</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Crédits</label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={creditsDelta}
                onChange={(e) => setCreditsDelta(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Montant monétaire</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={monetaryAmount}
                onChange={(e) => setMonetaryAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Devise</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as typeof currency)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="XOF">Franc CFA (XOF)</option>
                <option value="EUR">Euro (EUR)</option>
                <option value="USD">Dollar (USD)</option>
              </select>
            </div>
            {operationType === "refund_credit" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600">ID transaction d&apos;origine</label>
                <input
                  type="text"
                  required
                  value={referenceTxId}
                  onChange={(e) => setReferenceTxId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>
          <button
            type="submit"
            className="pj-btn rounded-2xl bg-client-600 px-4 py-2.5 text-xs font-semibold text-white"
          >
            Exécuter l&apos;opération (audit + réauthentification)
          </button>
        </form>
      )}

      <div role="tablist" aria-label="Registres financiers" className="flex flex-wrap gap-2">
        {(
          [
            ["transactions", `Transactions (${data?.transactions.length ?? 0})`],
            ["wallets", `Portefeuilles (${data?.wallets?.length ?? 0})`],
            ["boosts", `Boosts (${data?.boostOrders?.length ?? 0})`],
            ["payouts", `Retraits (${data?.payoutRequests?.length ?? 0})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={activeListTab === id}
            onClick={() => setActiveListTab(id)}
            className={`min-h-11 rounded-2xl px-4 py-2 text-xs font-semibold transition-colors ${
              activeListTab === id
                ? "bg-client-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeListTab === "transactions" && (
      <div className="soft-card overflow-hidden p-0">
        <div tabIndex={0} role="region" aria-label="Transactions financières" className="admin-table-region">
          <table className="admin-responsive-table w-full border-collapse text-left text-xs">
            <caption className="sr-only">Journal des transactions financières ProxyJob</caption>
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-4 py-3">Date</th>
                <th className="border-b border-slate-200 px-4 py-3">Type</th>
                <th className="border-b border-slate-200 px-4 py-3">UID</th>
                <th className="border-b border-slate-200 px-4 py-3">Crédits / Montant</th>
                <th className="border-b border-slate-200 px-4 py-3">Motif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.transactions.length ? (
                data.transactions.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Date" className="px-4 py-2.5 text-slate-500">
                      {t.createdAtIso ? new Date(t.createdAtIso).toLocaleString("fr-FR") : "—"}
                    </td>
                    <td data-label="Type" className="px-4 py-2.5 font-semibold text-slate-900">
                      {t.type}
                    </td>
                    <td data-label="UID" className="px-4 py-2.5 font-sans tabular-nums text-[11px] text-slate-600">
                      {t.userId}
                    </td>
                    <td data-label="Montant" className="px-4 py-2.5 font-semibold">
                      {t.creditsDelta >= 0 ? `+${t.creditsDelta}` : t.creditsDelta} cr. •{" "}
                      {formatMoneyAmount(t.monetaryAmount, t.currency)}
                    </td>
                    <td data-label="Motif" className="px-4 py-2.5 text-slate-600">
                      {sanitizeAdminDisplayText(t.reason)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    {loading ? "Chargement des transactions..." : "Aucune transaction financière enregistrée."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {activeListTab === "wallets" && (
        <div className="soft-card space-y-2 p-4">
          {data?.wallets?.length ? (
            data.wallets.map((w) => (
              <div key={w.uid} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                <span className="font-sans tabular-nums font-semibold text-slate-800">{w.uid}</span>
                <div className="flex flex-wrap gap-3 text-slate-600">
                  <span>Solde : <strong className="text-client-700">{w.balance} cr.</strong></span>
                  <span>Achetés : <strong>{w.lifetimePurchased} cr.</strong></span>
                  <span>Dépensés : <strong>{w.lifetimeSpent} cr.</strong></span>
                </div>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-xs text-slate-500">Aucun portefeuille enregistré.</p>
          )}
        </div>
      )}

      {activeListTab === "boosts" && (
        <div className="soft-card space-y-2 p-4">
          {data?.boostOrders?.length ? (
            data.boostOrders.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                <div>
                  <p className="font-sans tabular-nums font-semibold text-slate-900">{b.id}</p>
                  <p className="text-slate-500">UID : {String(b.userId ?? "—")}</p>
                </div>
                <span className="rounded-full bg-client-50 px-2.5 py-1 font-semibold text-client-700">
                  {String(b.status ?? "active")}
                </span>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-xs text-slate-500">Aucun boost commandé.</p>
          )}
        </div>
      )}

      {activeListTab === "payouts" && (
        <div className="soft-card space-y-2 p-4">
          {data?.payoutRequests?.length ? (
            data.payoutRequests.map((p) => {
              const pUid = String(p.userId ?? "");
              const pStatus = String(p.status ?? "pending");
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                  <div>
                    <p className="font-sans tabular-nums font-semibold text-slate-900">{p.id}</p>
                    <p className="text-slate-600">
                      UID : {pUid || "—"} • Statut : <strong>{pStatus}</strong>
                    </p>
                  </div>
                  {hasPerm(profile, "finance.write") && pStatus === "pending" && pUid && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingPayoutAction({ payoutId: p.id, targetUid: pUid, action: "payout_settle" })}
                        className="pj-btn min-h-11 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                      >
                        Marquer payé
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPayoutAction({ payoutId: p.id, targetUid: pUid, action: "payout_reject" })}
                        className="pj-btn min-h-11 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700"
                      >
                        Rejeter
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <p className="py-6 text-center text-xs text-slate-500">Aucune demande de retrait.</p>
          )}
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(pendingPayoutAction)}
        title={pendingPayoutAction?.action === "payout_settle" ? "Valider le retrait" : "Rejeter le retrait"}
        description="Cette décision financière est irréversible et journalisée dans adminAuditLogs."
        confirmLabel="Confirmer"
        tone={pendingPayoutAction?.action === "payout_reject" ? "danger" : "warning"}
        onCancel={() => setPendingPayoutAction(null)}
        onConfirm={async ({ reason }) => {
          if (!pendingPayoutAction) return;
          try {
            await adminFetch("/api/admin/finance", {
              method: "POST",
              body: JSON.stringify({
                targetUid: pendingPayoutAction.targetUid,
                operationType: pendingPayoutAction.action,
                payoutId: pendingPayoutAction.payoutId,
                reason,
              }),
            });
            setNotice(`Retrait ${pendingPayoutAction.payoutId} traité (${pendingPayoutAction.action}).`);
            setPendingPayoutAction(null);
            await load();
          } catch (err) {
            if (err instanceof AdminApiClientError && err.code === "REAUTH_REQUIRED") {
              setPendingPayoutAction(null);
              await onRequireReauth();
              return;
            }
            throw err;
          }
        }}
      />

      <AdminConfirmDialog
        open={confirmOpen}
        title={`Confirmer l'opération (${operationType})`}
        description="Cette écriture financière est atomique, immuable et journalisée dans adminAuditLogs."
        confirmLabel="Valider l'opération financière"
        tone="warning"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={async ({ reason }) => {
          try {
            const res = await adminFetch<{ ok: true; newBalance: number; transactionId: string }>(
              "/api/admin/finance",
              {
                method: "POST",
                body: JSON.stringify({
                  targetUid: targetUid.trim(),
                  operationType,
                  creditsDelta: Number(creditsDelta),
                  monetaryAmount: Number(monetaryAmount),
                  currency,
                  referenceTxId: referenceTxId.trim() || undefined,
                  reason,
                }),
              }
            );
            setConfirmOpen(false);
            setNotice(`Transaction ${res.transactionId} validée. Nouveau solde : ${res.newBalance} cr.`);
            await load();
          } catch (err) {
            if (err instanceof AdminApiClientError && err.code === "REAUTH_REQUIRED") {
              setConfirmOpen(false);
              await onRequireReauth();
              return;
            }
            throw err;
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// MODULE 6 : CONFIGURATION
// ---------------------------------------------------------------------------

export function AdminConfigView({
  profile,
  onRequireReauth,
}: {
  profile: AdminSessionProfile;
  onRequireReauth: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [serviceZones, setServiceZones] = useState("");
  const [categoriesText, setCategoriesText] = useState("");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [boostTariffXof, setBoostTariffXof] = useState("1500");
  const [feePercent, setFeePercent] = useState("0");
  const [payoutMinAmount, setPayoutMinAmount] = useState("5000");
  const [history, setHistory] = useState<
    Array<{ id: string; version?: number; changedKeys?: string[]; reason?: string; changedAtIso?: string }>
  >([]);

  const [confirmKind, setConfirmKind] = useState<"standard" | "critical" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<{
        ok: true;
        publicConfig: Record<string, unknown>;
        history: typeof history;
      }>("/api/admin/config");
      const pub = res.publicConfig ?? {};
      setVersion(typeof pub.version === "number" ? pub.version : 0);
      setAnnouncement(typeof pub.announcement === "string" ? pub.announcement : "");
      setServiceZones(
        Array.isArray(pub.serviceZones) ? (pub.serviceZones as string[]).join(", ") : ""
      );
      setCategoriesText(
        Array.isArray(pub.categories) ? (pub.categories as string[]).join(", ") : ""
      );
      setMaintenanceMode(pub.maintenanceMode === true);
      const tariffs = pub.tariffs as Record<string, unknown> | undefined;
      if (tariffs && typeof tariffs.boost24hXof === "number") {
        setBoostTariffXof(String(tariffs.boost24hXof));
      }
      if (typeof pub.feePercent === "number") {
        setFeePercent(String(pub.feePercent));
      }
      if (typeof pub.payoutMinAmount === "number") {
        setPayoutMinAmount(String(pub.payoutMinAmount));
      }
      setHistory(res.history ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger la configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Configuration de l&apos;application <span className="text-xs text-slate-500">(v{version})</span>
          </h1>
          <p className="text-xs text-slate-500">
            Toute modification tarifaire est historisée sans altérer les transactions passées.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      {loading && version === 0 ? (
        <div role="status" aria-label="Chargement de la configuration" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="pj-skeleton h-64 rounded-3xl" />
          <div className="pj-skeleton h-64 rounded-3xl" />
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="soft-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <Settings2 className="h-4 w-4 text-client-600" />
            Paramètres généraux
          </h3>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Annonce générale</label>
            <input
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Bannière d'information..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Catégories (séparées par virgules)</label>
            <input
              type="text"
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              placeholder="Plomberie, Électricité, Ménage..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Zones géographiques actives</label>
            <input
              type="text"
              value={serviceZones}
              onChange={(e) => setServiceZones(e.target.value)}
              placeholder="Cotonou, Abidjan, Dakar..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          {hasPerm(profile, "config.write") && (
            <button
              type="button"
              onClick={() => setConfirmKind("standard")}
              className="pj-btn rounded-2xl bg-client-600 px-4 py-2.5 text-xs font-semibold text-white"
            >
              Enregistrer paramètres généraux
            </button>
          )}
        </div>

        <div className="soft-card space-y-3 border-amber-200/80 p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Paramètres critiques (Super Admin)
          </h3>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Tarif Boost 24h (XOF)</label>
            <input
              type="number"
              min={0}
              value={boostTariffXof}
              onChange={(e) => setBoostTariffXof(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Commission plateforme (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.1"
                value={feePercent}
                onChange={(e) => setFeePercent(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Seuil min. retrait (XOF)</label>
              <input
                type="number"
                min={0}
                step={100}
                value={payoutMinAmount}
                onChange={(e) => setPayoutMinAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
            />
            Activer le mode maintenance global
          </label>
          {hasPerm(profile, "config.write_critical") ? (
            <button
              type="button"
              onClick={() => setConfirmKind("critical")}
              className="pj-btn rounded-2xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white"
            >
              Appliquer paramètres critiques
            </button>
          ) : (
            <p className="text-xs text-slate-500">
              Réservé au Super Administrateur.
            </p>
          )}
        </div>
      </div>
      )}

      {history.length > 0 && (
        <div className="soft-card space-y-2 p-5">
          <h3 className="font-display text-sm font-bold text-slate-900">Historique des versions</h3>
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                <strong>v{h.version}</strong> ({h.changedKeys?.join(", ")}) —{" "}
                {sanitizeAdminDisplayText(h.reason)}
              </div>
            ))}
          </div>
        </div>
      )}

      <AdminConfirmDialog
        open={confirmKind !== null}
        title={
          confirmKind === "critical"
            ? "Modifier les paramètres critiques"
            : "Enregistrer la configuration"
        }
        description="Un instantané complet sera enregistré dans appConfigHistory et journalisé."
        confirmLabel="Confirmer la mise à jour"
        tone={confirmKind === "critical" ? "warning" : "primary"}
        expectedPhrase={confirmKind === "critical" ? "CONFIRM_CRITICAL_CONFIG" : undefined}
        onCancel={() => setConfirmKind(null)}
        onConfirm={async ({ reason, confirmationPhrase }) => {
          const updates =
            confirmKind === "critical"
              ? {
                  maintenanceMode,
                  tariffs: { boost24hXof: Number(boostTariffXof) || 0 },
                  feePercent: Number(feePercent) || 0,
                  payoutMinAmount: Math.max(0, Math.round(Number(payoutMinAmount) || 0)),
                }
              : {
                  announcement: announcement.trim(),
                  categories: categoriesText
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  serviceZones: serviceZones
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                };
          try {
            const res = await adminFetch<{ ok: true; version: number }>("/api/admin/config", {
              method: "POST",
              body: JSON.stringify({
                updates,
                reason,
                confirmCritical: confirmationPhrase || undefined,
              }),
            });
            setConfirmKind(null);
            setNotice(`Configuration v${res.version} enregistrée.`);
            await load();
          } catch (err) {
            if (err instanceof AdminApiClientError && err.code === "REAUTH_REQUIRED") {
              setConfirmKind(null);
              await onRequireReauth();
              return;
            }
            throw err;
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// MODULE 7 : ÉQUIPE ADMIN
// ---------------------------------------------------------------------------

interface AdminTeamMember {
  uid: string;
  email: string;
  proxyjobId: string | null;
  role: AdminRole;
  status: string;
  claimsVersion: number;
  mfaEnrolled?: boolean;
  updatedAt: string;
}

export function AdminTeamView({
  profile,
  onRequireReauth,
}: {
  profile: AdminSessionProfile;
  onRequireReauth: () => Promise<void>;
}) {
  const [members, setMembers] = useState<AdminTeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [targetUid, setTargetUid] = useState("");
  const [newRole, setNewRole] = useState<AdminRole>("moderator");
  const [allowPendingMfaSetup, setAllowPendingMfaSetup] = useState(true);
  const [pendingAction, setPendingAction] = useState<
    | { mode: "assign" | "reactivate"; uid: string; role: AdminRole; email?: string }
    | { mode: "suspend" | "revoke" | "reset_mfa"; uid: string; email: string }
    | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<{ ok: true; admins: AdminTeamMember[] }>("/api/admin/roles");
      setMembers(res.admins);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger l'équipe admin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const canManage = hasPerm(profile, "admin.roles_manage");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Gestion des administrateurs
          </h1>
          <p className="text-xs text-slate-500">
            Principe de moindre privilège : seul le Super Administrateur attribue ou révoque les rôles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      {canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!targetUid.trim()) return;
            setPendingAction({ mode: "assign", uid: targetUid.trim(), role: newRole });
          }}
          className="soft-card space-y-3 p-5"
        >
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <UserPlus className="h-4 w-4 text-client-600" />
            Nommer ou modifier un administrateur
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              placeholder="Firebase UID (e-mail vérifié requis)"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as AdminRole)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            >
              {ADMIN_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button type="submit" className="pj-btn rounded-2xl bg-client-600 px-4 py-2 text-xs font-semibold text-white">
              Attribuer le rôle
            </button>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={allowPendingMfaSetup}
              onChange={(e) => setAllowPendingMfaSetup(e.target.checked)}
            />
            Autoriser l&apos;invitation préalable (la MFA restera exigée avant tout accès à /admin)
          </label>
        </form>
      )}

      <div className="space-y-2.5">
        {members.map((m) => (
          <div key={m.uid} className="soft-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm text-slate-900">{m.email}</strong>
                <span className="rounded-full bg-client-50 px-2.5 py-0.5 text-[11px] font-semibold text-client-700 ring-1 ring-client-200">
                  {m.role}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    m.status === "active"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {m.status}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    m.mfaEnrolled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {m.mfaEnrolled ? "MFA active" : "MFA en attente"}
                </span>
                {m.proxyjobId && <ProxyJobIdBadge proxyjobId={m.proxyjobId} variant="inline" />}
              </div>
              <p className="font-sans tabular-nums text-[11px] text-slate-500">
                UID : {m.uid} • Claims v{m.claimsVersion}
              </p>
            </div>
            {canManage && m.uid !== profile.uid && (
              <div className="flex flex-wrap gap-2">
                {m.status === "active" && (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ mode: "suspend", uid: m.uid, email: m.email })}
                    className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                  >
                    Suspendre
                  </button>
                )}
                {m.status === "suspended" && (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ mode: "reactivate", uid: m.uid, role: m.role, email: m.email })}
                    className="min-h-11 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700"
                  >
                    Réactiver
                  </button>
                )}
                {m.mfaEnrolled && m.status === "active" && (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ mode: "reset_mfa", uid: m.uid, email: m.email })}
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Réinitialiser MFA
                  </button>
                )}
                {m.status !== "revoked" && (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ mode: "revoke", uid: m.uid, email: m.email })}
                    className="min-h-11 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Révoquer
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <AdminConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.mode === "assign"
            ? `Attribuer le rôle ${pendingAction.role}`
            : pendingAction?.mode === "reactivate"
              ? `Réactiver ${pendingAction.email ?? pendingAction.uid}`
              : pendingAction?.mode === "reset_mfa"
                ? `Réinitialiser la MFA de ${pendingAction.email}`
                : `Révoquer/suspendre ${pendingAction?.email ?? ""}`
        }
        description="Tous les jetons de session de la cible seront immédiatement révoqués."
        confirmLabel="Confirmer"
        tone={pendingAction?.mode === "revoke" ? "danger" : "warning"}
        onCancel={() => setPendingAction(null)}
        onConfirm={async ({ reason }) => {
          if (!pendingAction) return;
          try {
            if (pendingAction.mode === "assign" || pendingAction.mode === "reactivate") {
              await adminFetch("/api/admin/roles", {
                method: "POST",
                body: JSON.stringify({
                  action: "assign",
                  targetUid: pendingAction.uid,
                  role: pendingAction.role,
                  allowPendingMfaSetup:
                    pendingAction.mode === "reactivate" ? true : allowPendingMfaSetup,
                  reason,
                }),
              });
              setNotice(
                pendingAction.mode === "reactivate"
                  ? `Accès administrateur réactivé pour ${pendingAction.email ?? pendingAction.uid}.`
                  : `Rôle ${pendingAction.role} attribué à ${pendingAction.uid}.`
              );
              if (pendingAction.mode === "assign") setTargetUid("");
            } else {
              await adminFetch("/api/admin/roles", {
                method: "POST",
                body: JSON.stringify({
                  action: pendingAction.mode,
                  targetUid: pendingAction.uid,
                  reason,
                }),
              });
              setNotice(`Action ${pendingAction.mode} appliquée pour ${pendingAction.email}.`);
            }
            setPendingAction(null);
            await load();
          } catch (err) {
            if (err instanceof AdminApiClientError && err.code === "REAUTH_REQUIRED") {
              setPendingAction(null);
              await onRequireReauth();
              return;
            }
            throw err;
          }
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// MODULE 8 : JOURNAL D'AUDIT
// ---------------------------------------------------------------------------

interface AuditLogEntry {
  id: string;
  adminEmail: string | null;
  adminProxyjobId: string | null;
  adminRole: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  outcome: string;
  errorCode: string | null;
  occurredAtIso: string;
  integrityValid: boolean;
}

export function AdminAuditView() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [outcome, setOutcome] = useState("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (outcome !== "all") sp.set("outcome", outcome);
      if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
      if (actionFilter.trim()) sp.set("action", actionFilter.trim());
      const res = await adminFetch<{ ok: true; logs: AuditLogEntry[] }>(
        `/api/admin/audit?${sp.toString()}`
      );
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger le journal d'audit.");
    } finally {
      setLoading(false);
    }
  }, [outcome, debouncedQ, actionFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Journal d&apos;activité &amp; d&apos;audit
          </h1>
          <p className="text-xs text-slate-500">
            Empreinte cryptographique vérifiée automatiquement pour détecter toute altération.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  `proxyjob-audit-${new Date().toISOString().slice(0, 10)}.csv`,
                  ["Date", "Role", "Email", "Action", "Cible", "Motif", "Resultat", "Integre"],
                  logs.map((l) => [
                    l.occurredAtIso,
                    l.adminRole,
                    l.adminEmail ?? "",
                    l.action,
                    `${l.targetType}:${l.targetId}`,
                    l.reason,
                    l.outcome,
                    l.integrityValid ? "oui" : "non",
                  ])
                )
              }
              className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>
      </div>

      <div className="soft-card grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Rechercher dans le journal d'audit"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="UID, e-mail, motif..."
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <input
          type="text"
          aria-label="Filtrer par action d'audit"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Action (ex. user.suspend)..."
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        />
        <select
          aria-label="Filtrer par résultat d'audit"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold"
        >
          <option value="all">Tous résultats</option>
          <option value="allowed">Autorisés</option>
          <option value="denied">Refusés</option>
        </select>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}

      <div className="soft-card overflow-hidden p-0">
        <div tabIndex={0} role="region" aria-label="Journal d'audit" className="admin-table-region">
          <table className="admin-responsive-table w-full border-collapse text-left text-xs">
            <caption className="sr-only">Entrées du journal d&apos;audit administratif</caption>
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-4 py-3">Date</th>
                <th className="border-b border-slate-200 px-4 py-3">Acteur</th>
                <th className="border-b border-slate-200 px-4 py-3">Action / Cible</th>
                <th className="border-b border-slate-200 px-4 py-3">Motif</th>
                <th className="border-b border-slate-200 px-4 py-3">Intégrité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && logs.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-4 py-3">
                      <div className="pj-skeleton h-10 rounded-xl" />
                    </td>
                  </tr>
                ))
              ) : logs.length ? (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td data-label="Date" className="px-4 py-2.5 text-slate-500">
                      {l.occurredAtIso ? new Date(l.occurredAtIso).toLocaleString("fr-FR") : "—"}
                    </td>
                    <td data-label="Acteur" className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{l.adminRole}</div>
                      <div className="text-[11px] text-slate-500">{l.adminEmail || "Système"}</div>
                    </td>
                    <td data-label="Action" className="px-4 py-2.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-sans tabular-nums text-[11px] font-semibold ${
                          l.outcome === "denied"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-slate-100 text-slate-800"
                        }`}
                      >
                        {l.action}
                      </span>
                      <div className="mt-0.5 font-sans tabular-nums text-[10px] text-slate-500">
                        {l.targetType} : {l.targetId}
                      </div>
                    </td>
                    <td data-label="Motif" className="px-4 py-2.5 text-slate-600">
                      {sanitizeAdminDisplayText(l.reason)}
                    </td>
                    <td data-label="Intégrité" className="px-4 py-2.5">
                      {l.integrityValid ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Intègre
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> Altéré
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    {loading ? "Chargement des journaux..." : "Aucune entrée d'audit."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PARAMÈTRES DE SÉCURITÉ & VERROUILLAGE D'URGENCE
// ---------------------------------------------------------------------------

export function AdminSecurityView({
  profile,
  onRequireReauth,
  onLogout,
}: {
  profile: AdminSessionProfile;
  onRequireReauth: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [lockdownOpen, setLockdownOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Paramètres de sécurité
        </h1>
        <p className="text-xs text-slate-500">
          Contrôle de votre session active, MFA et procédure de confinement d&apos;urgence.
        </p>
      </div>

      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="soft-card space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Session active
          </h3>
          <dl className="space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <dt>Compte :</dt>
              <dd className="font-semibold text-slate-900">{profile.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Rôle RBAC :</dt>
              <dd className="font-semibold text-client-700">{profile.role}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Facteur MFA :</dt>
              <dd className="font-semibold text-emerald-700">{profile.mfaFactor ?? "—"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>App Check vérifié :</dt>
              <dd className="font-semibold">{profile.appCheckVerified ? "Oui" : "Progressif"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Expiration session :</dt>
              <dd className="font-semibold">
                {new Date(profile.sessionExpiresAtSec * 1000).toLocaleString("fr-FR")}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => void onRequireReauth()}
              className="pj-btn rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5" /> Réauthentification forte
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="pj-btn rounded-2xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Lock className="h-3.5 w-3.5" /> Révoquer ma session
            </button>
          </div>
        </div>

        {hasPerm(profile, "admin.emergency_lockdown") && (
          <div className="soft-card space-y-3 border-2 border-rose-200 bg-rose-50/40 p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-rose-800">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              Suspension d&apos;urgence de l&apos;équipe admin
            </h3>
            <p className="text-xs text-rose-900">
              En cas de compromission suspectée d&apos;un poste d&apos;équipe, ce bouton suspend immédiatement tous les autres comptes administrateurs, efface leurs claims et révoque tous leurs jetons actifs.
            </p>
            <button
              type="button"
              onClick={() => setLockdownOpen(true)}
              className="pj-btn rounded-2xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Déclencher le verrouillage d&apos;urgence
            </button>
          </div>
        )}
      </div>

      <AdminConfirmDialog
        open={lockdownOpen}
        title="VERROUILLAGE D'URGENCE PROXYJOB ADMIN"
        description="Tous les autres comptes administrateurs seront suspendus immédiatement et leurs sessions actives révoquées."
        confirmLabel="Déclencher le verrouillage"
        tone="danger"
        reasonMinLength={10}
        expectedPhrase="LOCKDOWN_PROXYJOB_ADMIN"
        onCancel={() => setLockdownOpen(false)}
        onConfirm={async ({ reason, confirmationPhrase }) => {
          try {
            const res = await adminFetch<{ ok: true; suspendedCount: number }>(
              "/api/admin/lockdown",
              {
                method: "POST",
                body: JSON.stringify({
                  reason,
                  confirmationPhrase,
                  scope: "all_other_admins",
                }),
              }
            );
            setLockdownOpen(false);
            setNotice(`Verrouillage activé : ${res.suspendedCount} accès administrateur(s) suspendu(s).`);
          } catch (err) {
            if (err instanceof AdminApiClientError && err.code === "REAUTH_REQUIRED") {
              setLockdownOpen(false);
              await onRequireReauth();
              return;
            }
            throw err;
          }
        }}
      />
    </div>
  );
}
