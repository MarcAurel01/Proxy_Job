"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  Flag,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import {
  adminFetch,
  formatMoneyAmount,
  sanitizeAdminDisplayText,
  type AdminSessionProfile,
} from "@/lib/admin-client";
import type { AdminPermission } from "@/lib/admin-security";
import { safeImageSrc } from "@/lib/validation";
import { AdminConfirmDialog } from "./AdminConfirmDialog";

function hasPerm(profile: AdminSessionProfile, perm: AdminPermission): boolean {
  return profile.permissions.includes(perm);
}

// ---------------------------------------------------------------------------
// MODULE 2 : UTILISATEURS
// ---------------------------------------------------------------------------

interface AdminUserItem {
  uid: string;
  proxyjobId: string | null;
  name: string;
  city: string;
  spaces: string[];
  status: "active" | "suspended" | "banned" | "deleted";
  suspensionReason: string | null;
  email: string | null;
  phone: string | null;
  completedJobs: number;
  rating: number | null;
  createdAt: string;
}

interface AdminUserDetailResponse {
  includePii: boolean;
  user: {
    uid: string;
    proxyjobId: string | null;
    name: string;
    city: string;
    bio: string;
    spaces: string[];
    email: string | null;
    phone: string | null;
    suspended: boolean;
    banned: boolean;
    deletedPermanent: boolean;
    suspendedUntil?: string | null;
    suspensionReason: string | null;
    createdAt: string;
  };
  offersAsClientCount: number;
  offersAsArtisanCount: number;
  reportsAgainstCount: number;
  wallet: { balance?: number; lifetimePurchased?: number } | null;
  auditHistory: Array<{ id?: string; action?: string; reason?: string; occurredAtIso?: string }>;
}

export function AdminUsersView({
  profile,
  initialQuery = "",
  onRequireReauth,
}: {
  profile: AdminSessionProfile;
  initialQuery?: string;
  onRequireReauth: () => Promise<void>;
}) {
  const [q, setQ] = useState(initialQuery);
  const [debouncedQ, setDebouncedQ] = useState(initialQuery);
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [suspendHours, setSuspendHours] = useState<number>(72);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [includePii, setIncludePii] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [detail, setDetail] = useState<AdminUserDetailResponse | null>(null);
  const detailDialogRef = useRef<HTMLDialogElement | null>(null);

  const [pendingAction, setPendingAction] = useState<{
    user: AdminUserItem;
    action: "warn" | "suspend" | "reactivate" | "ban" | "delete_permanent";
  } | null>(null);

  useEffect(() => {
    setQ(initialQuery);
    setDebouncedQ(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await adminFetch<{
        ok: true;
        includePii: boolean;
        users: AdminUserItem[];
      }>(`/api/admin/users?${params.toString()}`);
      setUsers(res.users);
      setIncludePii(res.includePii);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les utilisateurs.");
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, roleFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(uid: string) {
    setError(null);
    try {
      const res = await adminFetch<AdminUserDetailResponse & { ok: true }>(
        `/api/admin/users?uid=${encodeURIComponent(uid)}`
      );
      setDetail(res);
      detailDialogRef.current?.showModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger ce profil.");
    }
  }

  const STATUS_BADGE: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    suspended: "bg-amber-50 text-amber-800 ring-amber-200",
    banned: "bg-rose-50 text-rose-700 ring-rose-200",
    deleted: "bg-slate-200 text-slate-700 ring-slate-300",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Gestion des utilisateurs
          </h1>
          <p className="text-xs text-slate-500">
            {includePii
              ? "Recherche par identifiant PJ-XXXXXXXX, nom, e-mail ou téléphone."
              : "Votre rôle masque les coordonnées privées (PII) — recherche par PJ-XXXXXXXX ou nom."}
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        className="soft-card grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-4"
      >
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="PJ-48291736, nom, ville..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filtrer par rôle"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">Tous les espaces</option>
          <option value="client">Clients</option>
          <option value="artisan">Jobeurs / Artisans</option>
          <option value="multi">Multi-rôles</option>
        </select>
        <select
          aria-label="Filtrer par statut"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="suspended">Suspendus</option>
          <option value="banned">Bannis</option>
          <option value="deleted">Supprimés</option>
        </select>
      </form>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {notice}
        </div>
      )}

      <div className="soft-card overflow-hidden p-0">
        <div tabIndex={0} role="region" aria-label="Liste des utilisateurs ProxyJob" className="admin-table-region">
          <table className="admin-responsive-table w-full border-collapse text-left text-xs">
            <caption className="sr-only">Utilisateurs de la plateforme ProxyJob</caption>
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-4 py-3">Identifiant PJ</th>
                <th className="border-b border-slate-200 px-4 py-3">Membre</th>
                <th className="border-b border-slate-200 px-4 py-3">Espaces</th>
                <th className="border-b border-slate-200 px-4 py-3">Statut</th>
                <th className="border-b border-slate-200 px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && users.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="px-4 py-3">
                      <div className="pj-skeleton h-10 rounded-xl" />
                    </td>
                  </tr>
                ))
              ) : users.length ? (
                users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td data-label="Identifiant" className="px-4 py-3 font-sans tabular-nums">
                      {u.proxyjobId ? (
                        <ProxyJobIdBadge proxyjobId={u.proxyjobId} variant="inline" />
                      ) : (
                        <span className="text-slate-400">Non attribué</span>
                      )}
                    </td>
                    <td data-label="Membre" className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{sanitizeAdminDisplayText(u.name)}</div>
                      <div className="text-[11px] text-slate-500">
                        {sanitizeAdminDisplayText(u.city) || "Ville non renseignée"}
                        {includePii && u.email ? ` • ${u.email}` : ""}
                      </div>
                    </td>
                    <td data-label="Espaces" className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.spaces.map((s) => (
                          <span
                            key={s}
                            className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td data-label="Statut" className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${STATUS_BADGE[u.status] ?? STATUS_BADGE.active}`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td data-label="Actions" className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetail(u.uid)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="inline h-3.5 w-3.5" /> Détails
                        </button>
                        {hasPerm(profile, "users.warn") && u.status !== "deleted" && (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ user: u, action: "warn" })}
                            className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800"
                          >
                            Avertir
                          </button>
                        )}
                        {hasPerm(profile, "users.suspend") && u.status === "active" && (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ user: u, action: "suspend" })}
                            className="rounded-xl border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900"
                          >
                            Suspendre
                          </button>
                        )}
                        {hasPerm(profile, "users.reactivate") && (u.status === "suspended" || u.status === "banned") && (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ user: u, action: "reactivate" })}
                            className="rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"
                          >
                            <UserCheck className="inline h-3 w-3" /> Réactiver
                          </button>
                        )}
                        {hasPerm(profile, "users.ban") && u.status !== "banned" && u.status !== "deleted" && (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ user: u, action: "ban" })}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700"
                          >
                            <Ban className="inline h-3 w-3" /> Bannir
                          </button>
                        )}
                        {hasPerm(profile, "users.delete_permanent") && u.status !== "deleted" && (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ user: u, action: "delete_permanent" })}
                            className="rounded-xl bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          >
                            <Trash2 className="inline h-3 w-3" /> Supprimer
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    {loading ? "Chargement des utilisateurs..." : "Aucun utilisateur trouvé."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <dialog
        ref={detailDialogRef}
        aria-labelledby="user-detail-title"
        onClose={() => {
          if (detailDialogRef.current) detailDialogRef.current.returnValue = "";
        }}
        className="m-auto w-[min(38rem,calc(100vw-2rem))] rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        {detail && (
          <div className="space-y-4 p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h1 id="user-detail-title" className="font-display text-lg font-bold text-slate-900">
                  {sanitizeAdminDisplayText(detail.user.name)}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {detail.user.proxyjobId && <ProxyJobIdBadge proxyjobId={detail.user.proxyjobId} variant="inline" />}
                  <span className="font-sans tabular-nums text-[11px]">UID : {detail.user.uid}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => detailDialogRef.current?.close()}
                aria-label="Fermer la fiche utilisateur"
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="text-[10px] font-semibold uppercase text-slate-500">Demandes client</span>
                <p className="mt-1 font-display text-lg font-bold">{detail.offersAsClientCount}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="text-[10px] font-semibold uppercase text-slate-500">Prestations artisan</span>
                <p className="mt-1 font-display text-lg font-bold">{detail.offersAsArtisanCount}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="text-[10px] font-semibold uppercase text-slate-500">Signalements reçus</span>
                <p className="mt-1 font-display text-lg font-bold text-rose-700">{detail.reportsAgainstCount}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3">
                <span className="text-[10px] font-semibold uppercase text-slate-500">Portefeuille crédits</span>
                <p className="mt-1 font-display text-lg font-bold text-client-700">
                  {detail.wallet ? `${detail.wallet.balance ?? 0} cr.` : "Aucun / Masqué"}
                </p>
              </div>
            </div>

            {detail.includePii && (
              <div className="rounded-2xl border border-slate-200 p-3 text-xs text-slate-700">
                <p>E-mail : <strong>{detail.user.email || "—"}</strong></p>
                <p className="mt-1">Téléphone : <strong>{detail.user.phone || "—"}</strong></p>
                <p className="mt-1">Ville : <strong>{sanitizeAdminDisplayText(detail.user.city) || "—"}</strong></p>
                {detail.user.suspendedUntil && (
                  <p className="mt-1 text-amber-800">
                    Suspendu jusqu&apos;au : <strong>{new Date(detail.user.suspendedUntil).toLocaleString("fr-FR")}</strong>
                  </p>
                )}
              </div>
            )}
            {detail.user.bio && (
              <p className="rounded-2xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {sanitizeAdminDisplayText(detail.user.bio)}
              </p>
            )}

            {detail.auditHistory.length > 0 && (
              <div className="space-y-1.5">
                <h2 className="text-xs font-bold uppercase text-slate-500">Historique d&apos;administration</h2>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {detail.auditHistory.map((h, i) => (
                    <div key={h.id ?? i} className="rounded-xl bg-slate-50 px-3 py-2 text-[11px]">
                      <span className="font-semibold text-slate-800">{h.action}</span> — {h.reason}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </dialog>

      {pendingAction?.action === "suspend" && (
        <div className="soft-card flex flex-wrap items-center justify-between gap-2 border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs">
          <span className="font-semibold text-amber-900">
            Durée de suspension sélectionnée pour {sanitizeAdminDisplayText(pendingAction.user.name)} :
          </span>
          <select
            aria-label="Durée de suspension"
            value={suspendHours}
            onChange={(e) => setSuspendHours(Number(e.target.value))}
            className="min-h-11 rounded-xl border border-amber-300 bg-white px-3 py-1.5 font-semibold text-slate-800"
          >
            <option value={24}>24 heures</option>
            <option value={72}>3 jours (72h)</option>
            <option value={168}>7 jours</option>
            <option value={720}>30 jours</option>
            <option value={0}>Durée indéterminée</option>
          </select>
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.action === "delete_permanent"
            ? `Suppression définitive — ${pendingAction.user.name}`
            : pendingAction?.action === "ban"
              ? `Bannir le compte — ${pendingAction.user.name}`
              : pendingAction?.action === "suspend"
                ? `Suspendre temporairement — ${pendingAction.user.name}`
                : pendingAction?.action === "reactivate"
                  ? `Réactiver — ${pendingAction.user.name}`
                  : `Avertir — ${pendingAction?.user.name ?? ""}`
        }
        description={
          pendingAction?.action === "delete_permanent"
            ? "Le profil public et les coordonnées seront anonymisés définitivement tout en conservant les traces financières et de litiges obligatoires."
            : "Cette décision sera enregistrée dans le journal d'audit immuable avec votre identifiant et votre motif."
        }
        confirmLabel="Confirmer l'opération"
        tone={
          pendingAction?.action === "delete_permanent" || pendingAction?.action === "ban"
            ? "danger"
            : pendingAction?.action === "suspend"
              ? "warning"
              : "primary"
        }
        expectedPhrase={
          pendingAction?.action === "delete_permanent"
            ? `DELETE_PERMANENT_USER_${pendingAction.user.uid}`
            : undefined
        }
        onCancel={() => setPendingAction(null)}
        onConfirm={async ({ reason, confirmationPhrase }) => {
          if (!pendingAction) return;
          try {
            await adminFetch("/api/admin/users", {
              method: "POST",
              body: JSON.stringify({
                targetUid: pendingAction.user.uid,
                action: pendingAction.action,
                reason,
                confirmationPhrase,
                ...(pendingAction.action === "suspend" && suspendHours > 0 ? { suspendHours } : {}),
              }),
            });
            setNotice(`Action "${pendingAction.action}" exécutée et journalisée pour ${pendingAction.user.name}.`);
            setPendingAction(null);
            await load();
          } catch (err) {
            if (err instanceof Error && "code" in err && (err as { code?: string }).code === "REAUTH_REQUIRED") {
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
// MODULE 3 : SIGNALEMENTS ET MODÉRATION
// ---------------------------------------------------------------------------

interface AdminReportItem {
  id: string;
  reporterId: string;
  reporterProxyjobId: string | null;
  reportedId: string;
  reportedProxyjobId: string | null;
  reason: string;
  evidenceUrls: string[];
  status: string;
  decisionReason: string | null;
  internalNotes: Array<{ authorRole?: string; note?: string; createdAt?: string }>;
  reportedTotalReports: number;
  createdAt: string;
}

export function AdminReportsView({ profile }: { profile: AdminSessionProfile }) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editing, setEditing] = useState<AdminReportItem | null>(null);
  const [nextStatus, setNextStatus] = useState<"nouveau" | "en_examen" | "en_attente" | "resolu" | "rejete">("en_examen");
  const [actionOnReported, setActionOnReported] = useState<"none" | "warn" | "suspend">("none");
  const [internalNote, setInternalNote] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
      const res = await adminFetch<{ ok: true; reports: AdminReportItem[] }>(
        `/api/admin/reports?${sp.toString()}`
      );
      setReports(res.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les signalements.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Signalements et modération
          </h1>
          <p className="text-xs text-slate-500">
            Chaque décision exige un motif enregistré dans le journal d&apos;audit.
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

      <div className="soft-card grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrer par PJ-XXXXXXXX ou motif..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filtrer par statut de signalement"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">Tous les statuts</option>
          <option value="nouveau">Nouveau</option>
          <option value="en_examen">En examen</option>
          <option value="en_attente">En attente</option>
          <option value="resolu">Résolu</option>
          <option value="rejete">Rejeté</option>
        </select>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      <div className="space-y-3">
        {loading && reports.length === 0 ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="pj-skeleton h-28 rounded-3xl" />
          ))
        ) : reports.length ? (
          reports.map((r) => (
            <div key={r.id} className="soft-card space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                      {r.status}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">
                      {sanitizeAdminDisplayText(r.reason)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      Déclarant :
                      {r.reporterProxyjobId ? (
                        <ProxyJobIdBadge proxyjobId={r.reporterProxyjobId} variant="inline" />
                      ) : (
                        <strong>{r.reporterId}</strong>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      Cible :
                      {r.reportedProxyjobId ? (
                        <ProxyJobIdBadge proxyjobId={r.reportedProxyjobId} variant="inline" />
                      ) : (
                        <strong>{r.reportedId}</strong>
                      )}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
                        {r.reportedTotalReports} dossier(s)
                      </span>
                    </span>
                  </div>
                </div>

                {hasPerm(profile, "reports.review") && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(r);
                      setNextStatus("en_examen");
                      setActionOnReported("none");
                      setInternalNote("");
                    }}
                    className="pj-btn rounded-2xl bg-client-600 px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Traiter le dossier
                  </button>
                )}
              </div>

              {r.evidenceUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {r.evidenceUrls.map((rawUrl, idx) => {
                    const safeUrl = safeImageSrc(rawUrl);
                    if (!safeUrl) return null;
                    return (
                      <a
                        key={`${r.id}-ev-${idx}`}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block h-16 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={safeUrl}
                          alt={`Preuve ${idx + 1}`}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </a>
                    );
                  })}
                </div>
              )}
              {r.decisionReason && (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  Décision actuelle : <strong>{sanitizeAdminDisplayText(r.decisionReason)}</strong>
                </p>
              )}
              {r.internalNotes.length > 0 && (
                <div className="space-y-1 border-t border-slate-100 pt-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">Notes internes</p>
                  {r.internalNotes.map((n, idx) => (
                    <p key={idx} className="text-xs text-slate-600">
                      <strong className="text-slate-800">{n.authorRole}</strong> : {sanitizeAdminDisplayText(n.note)}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="soft-card p-8 text-center text-sm text-slate-500">
            {loading ? "Chargement des signalements..." : "Aucun signalement correspondant."}
          </div>
        )}
      </div>

      {editing && (
        <div className="soft-card space-y-3 border-2 border-client-200 p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900">
              Décision sur signalement {editing.id}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Nouveau statut</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as typeof nextStatus)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="nouveau">Nouveau</option>
                <option value="en_examen">En examen</option>
                <option value="en_attente">En attente d&apos;infos</option>
                {hasPerm(profile, "reports.resolve") && <option value="resolu">Résolu</option>}
                {hasPerm(profile, "reports.resolve") && <option value="rejete">Rejeté</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Action associée sur la cible</label>
              <select
                value={actionOnReported}
                onChange={(e) => setActionOnReported(e.target.value as typeof actionOnReported)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="none">Aucune sanction immédiate</option>
                {hasPerm(profile, "users.warn") && <option value="warn">Envoyer un avertissement</option>}
                {hasPerm(profile, "users.suspend") && <option value="suspend">Suspendre le compte</option>}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Note interne (optionnelle)</label>
            <input
              type="text"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Note réservée à l'équipe de modération..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
          </div>
          <AdminReportSubmitButton
            editing={editing}
            nextStatus={nextStatus}
            actionOnReported={actionOnReported}
            internalNote={internalNote}
            onDone={async (msg) => {
              setEditing(null);
              setNotice(msg);
              await load();
            }}
          />
        </div>
      )}
    </div>
  );
}

function AdminReportSubmitButton({
  editing,
  nextStatus,
  actionOnReported,
  internalNote,
  onDone,
}: {
  editing: AdminReportItem;
  nextStatus: string;
  actionOnReported: string;
  internalNote: string;
  onDone: (msg: string) => Promise<void>;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="pj-btn rounded-2xl bg-client-600 px-4 py-2.5 text-xs font-semibold text-white"
      >
        Valider et journaliser la décision
      </button>
      <AdminConfirmDialog
        open={confirmOpen}
        title={`Enregistrer la décision (${nextStatus})`}
        description="Un motif officiel obligatoire sera enregistré dans le journal d'audit."
        confirmLabel="Enregistrer"
        tone={actionOnReported === "suspend" ? "warning" : "primary"}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={async ({ reason }) => {
          await adminFetch("/api/admin/reports", {
            method: "POST",
            body: JSON.stringify({
              reportId: editing.id,
              nextStatus,
              decisionReason: reason,
              internalNote,
              actionOnReported,
            }),
          });
          setConfirmOpen(false);
          await onDone(`Signalement ${editing.id} mis à jour (${nextStatus}).`);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// MODULE 4 : PRESTATIONS ET DEMANDES
// ---------------------------------------------------------------------------

interface AdminOfferItem {
  id: string;
  title: string;
  category: string;
  city: string;
  budget: number | null;
  status: string;
  clientId: string;
  clientProxyjobId: string | null;
  acceptedArtisanId: string | null;
  acceptedArtisanProxyjobId: string | null;
  flaggedSuspicious: boolean;
  suspiciousSignals: string[];
  createdAt: string;
}

export function AdminOffersView({ profile }: { profile: AdminSessionProfile }) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [suspiciousOnly, setSuspiciousOnly] = useState(false);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [offers, setOffers] = useState<AdminOfferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingMod, setPendingMod] = useState<{
    offer: AdminOfferItem;
    action: "flag_suspicious" | "unflag_suspicious" | "cancel_by_admin";
  } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (suspiciousOnly) sp.set("suspicious", "true");
      if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
      const res = await adminFetch<{ ok: true; offers: AdminOfferItem[] }>(
        `/api/admin/offers?${sp.toString()}`
      );
      setOffers(res.offers);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les prestations.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, suspiciousOnly, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Supervision des prestations
          </h1>
          <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            Règle stricte respectée : seul le client peut valider une prestation comme terminée.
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

      <div className="soft-card grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Titre ou PJ-XXXXXXXX..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filtrer par statut de prestation"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">Tous statuts</option>
          <option value="open">Ouvertes</option>
          <option value="in_progress">En cours</option>
          <option value="pending_validation">Attente client</option>
          <option value="completed">Terminées (client)</option>
          <option value="cancelled_by_admin">Annulées admin</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={suspiciousOnly}
            onChange={(e) => setSuspiciousOnly(e.target.checked)}
          />
          Suspectes uniquement
        </label>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{error}</div>}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">{notice}</div>}

      <div className="space-y-3">
        {loading && offers.length === 0 ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="pj-skeleton h-28 rounded-3xl" />
          ))
        ) : offers.length ? (
          offers.map((o) => (
            <div key={o.id} className="soft-card flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{sanitizeAdminDisplayText(o.title)}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {o.status}
                  </span>
                  {o.suspiciousSignals.map((sig) => (
                    <span
                      key={sig}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200"
                    >
                      <AlertTriangle className="h-3 w-3" /> {sig}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                  <span>{o.category || "Général"} • {o.city || "—"}</span>
                  {o.budget !== null && <strong>{formatMoneyAmount(o.budget, "XOF")}</strong>}
                  {o.clientProxyjobId && (
                    <span className="inline-flex items-center gap-1">
                      Client : <ProxyJobIdBadge proxyjobId={o.clientProxyjobId} variant="inline" />
                    </span>
                  )}
                  {o.acceptedArtisanProxyjobId && (
                    <span className="inline-flex items-center gap-1">
                      Jobeur : <ProxyJobIdBadge proxyjobId={o.acceptedArtisanProxyjobId} variant="inline" />
                    </span>
                  )}
                </div>
              </div>

              {hasPerm(profile, "offers.moderate") && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPendingMod({
                        offer: o,
                        action: o.flaggedSuspicious ? "unflag_suspicious" : "flag_suspicious",
                      })
                    }
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                  >
                    <Flag className="inline h-3.5 w-3.5" />{" "}
                    {o.flaggedSuspicious ? "Lever alerte" : "Marquer suspecte"}
                  </button>
                  {o.status !== "completed" && o.status !== "cancelled_by_admin" && (
                    <button
                      type="button"
                      onClick={() => setPendingMod({ offer: o, action: "cancel_by_admin" })}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                    >
                      <ShieldAlert className="inline h-3.5 w-3.5" /> Annuler (modération)
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="soft-card p-8 text-center text-sm text-slate-500">
            {loading ? "Chargement des prestations..." : "Aucune prestation trouvée."}
          </div>
        )}
      </div>

      <AdminConfirmDialog
        open={Boolean(pendingMod)}
        title={
          pendingMod?.action === "cancel_by_admin"
            ? "Annuler la demande (modération)"
            : pendingMod?.action === "flag_suspicious"
              ? "Marquer comme activité suspecte"
              : "Retirer le signalement suspect"
        }
        description="Motif obligatoire enregistré dans l'audit. Aucun administrateur ne peut marquer une prestation comme terminée."
        confirmLabel="Confirmer"
        tone={pendingMod?.action === "cancel_by_admin" ? "danger" : "warning"}
        onCancel={() => setPendingMod(null)}
        onConfirm={async ({ reason }) => {
          if (!pendingMod) return;
          await adminFetch("/api/admin/offers", {
            method: "POST",
            body: JSON.stringify({
              offerId: pendingMod.offer.id,
              action: pendingMod.action,
              reason,
            }),
          });
          setNotice(`Prestation "${pendingMod.offer.title}" modérée (${pendingMod.action}).`);
          setPendingMod(null);
          await load();
        }}
      />
    </div>
  );
}
