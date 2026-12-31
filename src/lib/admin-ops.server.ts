import {
  ADMIN_AUDIT_LOGS_COLLECTION,
  ADMIN_REGISTRY_COLLECTION,
  computeAuditIntegrityHash,
  getDefaultAdminServerDeps,
  writeAdminAuditLog,
  type AdminServerDeps,
} from "./admin-audit.server";
import { getFirebaseErrorCode, type VerifiedAdminContext } from "./admin-auth.server";
import { revokeAllServerMfaSessionsForUid } from "./admin-mfa.server";
import {
  ADMIN_REAUTH_MAX_AGE_SEC,
  AdminSecurityError,
  hasAdminPermission,
  validateAdminActionReason,
  type AdminPermission,
} from "./admin-security";
import { adminRtdb } from "./firebase-admin";
import { isProxyjobIdSearchQuery, normalizeProxyjobIdSearch } from "./proxyjob-id";
import { safeImageSrc, sanitizeText as sanitizeUserText } from "./validation";

if (typeof window !== "undefined") {
  throw new Error("admin-ops.server ne doit jamais être importé côté navigateur.");
}

function assertPerm(actor: VerifiedAdminContext, permission: AdminPermission): void {
  if (!hasAdminPermission(actor.role, permission)) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Votre rôle administratif ne dispose pas de la permission requise pour cette opération.",
      403
    );
  }
}

export function parseDateMs(raw: unknown): number | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === "object" && raw !== null && "toDate" in raw && typeof (raw as { toDate: unknown }).toDate === "function") {
    const dt = (raw as { toDate: () => Date }).toDate();
    return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
  }
  return null;
}

function readProxyjobId(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  const val = data.proxyjob_id ?? data.proxyjobId;
  return typeof val === "string" && val.trim() ? val.trim() : null;
}

function extractSafeEvidenceUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const safe = safeImageSrc(item);
    if (safe) out.push(safe);
    if (out.length >= 6) break;
  }
  return out;
}

async function clearPresenceBestEffort(uid: string): Promise<void> {
  if (typeof adminRtdb?.ref !== "function") return;
  await Promise.race([
    adminRtdb.ref(`presence/${uid}`).remove(),
    new Promise<void>((resolve) => setTimeout(resolve, 2500)),
  ]).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// MODULE 1 : TABLEAU DE BORD (DONNÉES RÉELLES FIRESTORE)
// ---------------------------------------------------------------------------

export type DashboardGranularity = "day" | "week" | "month" | "quarter" | "year";

const SHORT_MONTHS_FR = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

function computeIsoWeekKey(d: Date): { key: string; label: string; fullLabel: string } {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = start.getUTCDay() || 7;
  start.setUTCDate(start.getUTCDate() - dayNum + 1);
  const y = start.getUTCFullYear();
  const m = String(start.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(start.getUTCDate()).padStart(2, "0");
  return {
    key: `${y}-${m}-${dd}`,
    label: `${start.getUTCDate()} ${SHORT_MONTHS_FR[start.getUTCMonth()]}`,
    fullLabel: `Semaine du ${start.getUTCDate()} ${SHORT_MONTHS_FR[start.getUTCMonth()]} ${y}`,
  };
}

function bucketMeta(
  ms: number,
  granularity: DashboardGranularity
): { key: string; label: string; fullLabel: string } {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const mIdx = d.getUTCMonth();
  const dd = d.getUTCDate();
  if (granularity === "day") {
    const key = d.toISOString().slice(0, 10);
    return {
      key,
      label: `${dd} ${SHORT_MONTHS_FR[mIdx]}`,
      fullLabel: `${dd} ${SHORT_MONTHS_FR[mIdx]} ${y}`,
    };
  }
  if (granularity === "week") {
    return computeIsoWeekKey(d);
  }
  if (granularity === "month") {
    const m = String(mIdx + 1).padStart(2, "0");
    return {
      key: `${y}-${m}`,
      label: `${SHORT_MONTHS_FR[mIdx]} ${String(y).slice(2)}`,
      fullLabel: `${SHORT_MONTHS_FR[mIdx]} ${y}`,
    };
  }
  if (granularity === "quarter") {
    const q = Math.floor(mIdx / 3) + 1;
    return {
      key: `${y}-Q${q}`,
      label: `T${q} ${String(y).slice(2)}`,
      fullLabel: `${q === 1 ? "1er" : `${q}e`} trimestre ${y}`,
    };
  }
  return { key: String(y), label: String(y), fullLabel: `Année ${y}` };
}

function chooseGranularity(rangeDays: number): DashboardGranularity {
  if (rangeDays <= 45) return "day";
  if (rangeDays <= 210) return "week";
  if (rangeDays <= 1150) return "month";
  if (rangeDays <= 2200) return "quarter";
  return "year";
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

function resolveDashboardPeriod(
  options: { rangeDays?: number; period?: string; value?: number; unit?: "day" | "month" | "year" },
  nowMs: number,
  earliestMs: number | null
): { rangeDays: number; isAllTime: boolean; periodLabel: string; startMs: number } {
  const dayMs = 86_400_000;
  const startOfToday = new Date(nowMs);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  if (options.period === "all") {
    const baseMs = earliestMs !== null && earliestMs < todayMs ? earliestMs : todayMs - 29 * dayMs;
    const rawDays = Math.max(7, Math.ceil((todayMs - baseMs) / dayMs) + 1);
    const cappedDays = Math.min(rawDays, 36_500);
    return {
      rangeDays: cappedDays,
      isAllTime: true,
      periodLabel: "Tout l'historique",
      startMs: todayMs - (cappedDays - 1) * dayMs,
    };
  }

  if (
    typeof options.value === "number" &&
    Number.isFinite(options.value) &&
    options.value >= 1 &&
    options.unit
  ) {
    const v = Math.min(Math.round(options.value), 1000);
    if (options.unit === "day") {
      return {
        rangeDays: v,
        isAllTime: false,
        periodLabel: v === 1 ? "Dernières 24 h" : `${v} derniers jours`,
        startMs: todayMs - (v - 1) * dayMs,
      };
    }
    if (options.unit === "month") {
      const approxDays = Math.min(Math.round(v * 30.4375), 36_500);
      return {
        rangeDays: approxDays,
        isAllTime: false,
        periodLabel: v === 1 ? "Dernier mois" : `${v} derniers mois`,
        startMs: todayMs - (approxDays - 1) * dayMs,
      };
    }
    const approxDays = Math.min(Math.round(v * 365.25), 36_500);
    return {
      rangeDays: approxDays,
      isAllTime: false,
      periodLabel: v === 1 ? "1 dernière année" : `${v} dernières années`,
      startMs: todayMs - (approxDays - 1) * dayMs,
    };
  }

  const rawDays =
    typeof options.rangeDays === "number" && Number.isFinite(options.rangeDays) && options.rangeDays >= 1
      ? Math.min(Math.round(options.rangeDays), 36_500)
      : 30;
  let periodLabel = `${rawDays} derniers jours`;
  if (rawDays === 365 || rawDays === 366) periodLabel = "1 dernière année";
  else if (rawDays % 365 === 0 && rawDays >= 730) periodLabel = `${rawDays / 365} dernières années`;
  else if (rawDays >= 540 && rawDays <= 560) periodLabel = "18 derniers mois";
  return {
    rangeDays: rawDays,
    isAllTime: false,
    periodLabel,
    startMs: todayMs - (rawDays - 1) * dayMs,
  };
}

function advanceBucketCursor(ms: number, granularity: DashboardGranularity): number {
  const d = new Date(ms);
  if (granularity === "day") return ms + 86_400_000;
  if (granularity === "week") return ms + 7 * 86_400_000;
  if (granularity === "month") {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  }
  if (granularity === "quarter") {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1);
  }
  return Date.UTC(d.getUTCFullYear() + 1, 0, 1);
}

function alignBucketStart(ms: number, granularity: DashboardGranularity): number {
  const d = new Date(ms);
  if (granularity === "day") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (granularity === "week") {
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = start.getUTCDay() || 7;
    start.setUTCDate(start.getUTCDate() - dayNum + 1);
    return start.getTime();
  }
  if (granularity === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (granularity === "quarter") {
    const qStart = Math.floor(d.getUTCMonth() / 3) * 3;
    return Date.UTC(d.getUTCFullYear(), qStart, 1);
  }
  return Date.UTC(d.getUTCFullYear(), 0, 1);
}

export async function getAdminDashboardMetrics(
  actor: VerifiedAdminContext,
  options: {
    rangeDays?: number;
    period?: string;
    value?: number;
    unit?: "day" | "month" | "year";
    nowMs?: number;
  } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "dashboard.read");
  const nowMs = options.nowMs ?? Date.now();
  const startOfDay = new Date(nowMs);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const dayStartMs = startOfDay.getTime();
  const weekStartMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const monthStartMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  const canReadFinance = hasAdminPermission(actor.role, "finance.read");
  const QUERY_CAP = 5000;

  const [usersSnap, offersSnap, reportsSnap, feedbackSnap, txSnap] = await Promise.all([
    deps.db.collection("users").limit(QUERY_CAP).get(),
    deps.db.collection("offers").limit(QUERY_CAP).get(),
    deps.db.collection("reports").limit(QUERY_CAP).get(),
    deps.db.collection("appFeedback").limit(QUERY_CAP).get(),
    canReadFinance ? deps.db.collection("financialTransactions").limit(QUERY_CAP).get() : Promise.resolve(null),
  ]);

  const truncated =
    usersSnap.size >= QUERY_CAP ||
    offersSnap.size >= QUERY_CAP ||
    reportsSnap.size >= QUERY_CAP ||
    feedbackSnap.size >= QUERY_CAP;

  let earliestMs: number | null = null;
  const trackEarliest = (ms: number | null) => {
    if (ms !== null && (earliestMs === null || ms < earliestMs)) earliestMs = ms;
  };
  for (const doc of usersSnap.docs) trackEarliest(parseDateMs((doc.data() as Record<string, unknown>).createdAt));
  for (const doc of offersSnap.docs) trackEarliest(parseDateMs((doc.data() as Record<string, unknown>).createdAt));
  for (const doc of reportsSnap.docs) trackEarliest(parseDateMs((doc.data() as Record<string, unknown>).createdAt));

  const { rangeDays, isAllTime, periodLabel, startMs } = resolveDashboardPeriod(
    options,
    nowMs,
    earliestMs
  );
  const granularity = chooseGranularity(rangeDays);
  const prevStartMs = startMs - rangeDays * 86_400_000;

  let clientsCount = 0;
  let artisansCount = 0;
  let multiRoleCount = 0;
  let newToday = 0;
  let newThisWeek = 0;
  let newThisMonth = 0;
  let activeUsers = 0;
  let suspendedUsers = 0;
  let bannedUsers = 0;

  const buckets = new Map<
    string,
    {
      date: string;
      label: string;
      fullLabel: string;
      signups: number;
      offers: number;
      completedOffers: number;
      reports: number;
    }
  >();

  let cursor = alignBucketStart(startMs, granularity);
  const endAligned = alignBucketStart(dayStartMs, granularity);
  let safety = 0;
  while (cursor <= endAligned && safety < 240) {
    const meta = bucketMeta(cursor, granularity);
    if (!buckets.has(meta.key)) {
      buckets.set(meta.key, {
        date: meta.key,
        label: meta.label,
        fullLabel: meta.fullLabel,
        signups: 0,
        offers: 0,
        completedOffers: 0,
        reports: 0,
      });
    }
    cursor = advanceBucketCursor(cursor, granularity);
    safety++;
  }

  const periodTotals = { signups: 0, offers: 0, completedOffers: 0, reports: 0 };
  const previousTotals = { signups: 0, offers: 0, completedOffers: 0, reports: 0 };

  for (const doc of usersSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const spaces = Array.isArray(d.spaces) ? (d.spaces as string[]) : ["client"];
    const hasClient = spaces.includes("client");
    const hasArtisan = spaces.includes("artisan");
    if (hasClient) clientsCount++;
    if (hasArtisan) artisansCount++;
    if (hasClient && hasArtisan) multiRoleCount++;

    const suspendedUntilMs = parseDateMs(d.suspendedUntil);
    const isSuspensionActive =
      d.suspended === true && (suspendedUntilMs === null || suspendedUntilMs > nowMs);
    const isBanned = d.banned === true;
    if (isSuspensionActive && !isBanned && d.deletedPermanent !== true) suspendedUsers++;
    if (isBanned) bannedUsers++;
    if (!isSuspensionActive && !isBanned && d.deletedPermanent !== true) activeUsers++;

    const createdMs = parseDateMs(d.createdAt);
    if (createdMs !== null) {
      if (createdMs >= dayStartMs) newToday++;
      if (createdMs >= weekStartMs) newThisWeek++;
      if (createdMs >= monthStartMs) newThisMonth++;
      if (createdMs >= startMs && createdMs <= nowMs) {
        periodTotals.signups++;
        const meta = bucketMeta(createdMs, granularity);
        const b = buckets.get(meta.key);
        if (b) b.signups++;
      } else if (!isAllTime && createdMs >= prevStartMs && createdMs < startMs) {
        previousTotals.signups++;
      }
    }
  }

  let openOffers = 0;
  let inProgressOffers = 0;
  let pendingValidationOffers = 0;
  let completedOffers = 0;
  let cancelledOffers = 0;

  for (const doc of offersSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const status = String(d.status ?? "open");
    if (status === "open") openOffers++;
    else if (status === "in_progress") inProgressOffers++;
    else if (status === "pending_validation") pendingValidationOffers++;
    else if (status === "completed") completedOffers++;
    else if (status === "cancelled" || status === "cancelled_by_admin") cancelledOffers++;

    const createdMs = parseDateMs(d.createdAt);
    if (createdMs !== null) {
      if (createdMs >= startMs && createdMs <= nowMs) {
        periodTotals.offers++;
        if (status === "completed") periodTotals.completedOffers++;
        const meta = bucketMeta(createdMs, granularity);
        const b = buckets.get(meta.key);
        if (b) {
          b.offers++;
          if (status === "completed") b.completedOffers++;
        }
      } else if (!isAllTime && createdMs >= prevStartMs && createdMs < startMs) {
        previousTotals.offers++;
        if (status === "completed") previousTotals.completedOffers++;
      }
    }
  }

  let pendingReports = 0;
  for (const doc of reportsSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const st = String(d.status ?? "nouveau");
    if (st === "open" || st === "new" || st === "nouveau" || st === "en_examen" || st === "en_attente") {
      pendingReports++;
    }
    const createdMs = parseDateMs(d.createdAt);
    if (createdMs !== null) {
      if (createdMs >= startMs && createdMs <= nowMs) {
        periodTotals.reports++;
        const meta = bucketMeta(createdMs, granularity);
        const b = buckets.get(meta.key);
        if (b) b.reports++;
      } else if (!isAllTime && createdMs >= prevStartMs && createdMs < startMs) {
        previousTotals.reports++;
      }
    }
  }

  let pendingFeedback = 0;
  let bugsFeedback = 0;
  for (const doc of feedbackSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const st = String(d.status ?? "nouveau");
    if (st === "nouveau" || st === "en_examen") pendingFeedback++;
    if (String(d.kind ?? "") === "bug" && (st === "nouveau" || st === "en_examen")) bugsFeedback++;
  }

  let revenueByCurrency: Record<string, number> | null = null;
  if (txSnap) {
    revenueByCurrency = { XOF: 0, EUR: 0, USD: 0 };
    for (const doc of txSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const type = String(d.type ?? "");
      const status = String(d.status ?? "settled");
      if (
        status === "settled" &&
        (type === "credit_purchase" || type === "boost_payment" || type === "publication_fee")
      ) {
        const cur = typeof d.currency === "string" && d.currency in revenueByCurrency ? d.currency : "XOF";
        const amt = typeof d.monetaryAmount === "number" && Number.isFinite(d.monetaryAmount) ? d.monetaryAmount : 0;
        revenueByCurrency[cur] += amt;
      }
    }
  }

  return {
    rangeDays,
    isAllTime,
    periodLabel,
    granularity,
    truncated,
    generatedAtIso: new Date(nowMs).toISOString(),
    metrics: {
      totalUsers: usersSnap.size,
      clientsCount,
      artisansCount,
      multiRoleCount,
      newToday,
      newThisWeek,
      newThisMonth,
      activeUsers,
      suspendedUsers,
      bannedUsers,
      totalOffers: offersSnap.size,
      openOffers,
      inProgressOffers,
      pendingValidationOffers,
      completedOffers,
      cancelledOffers,
      totalReports: reportsSnap.size,
      pendingReports,
      totalFeedback: feedbackSnap.size,
      pendingFeedback,
      bugsFeedback,
      revenueByCurrency,
    },
    periodTotals,
    previousTotals,
    deltasPct: isAllTime
      ? null
      : {
          signups: computeDeltaPct(periodTotals.signups, previousTotals.signups),
          offers: computeDeltaPct(periodTotals.offers, previousTotals.offers),
          completedOffers: computeDeltaPct(
            periodTotals.completedOffers,
            previousTotals.completedOffers
          ),
          reports: computeDeltaPct(periodTotals.reports, previousTotals.reports),
        },
    timeline: Array.from(buckets.values()),
  };
}

// ---------------------------------------------------------------------------
// MODULE 2 : GESTION DES UTILISATEURS
// ---------------------------------------------------------------------------

export async function listAdminUsers(
  actor: VerifiedAdminContext,
  options: { q?: string; roleFilter?: string; statusFilter?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "users.read");
  const includePii = hasAdminPermission(actor.role, "users.read_pii");
  const rawQuery = (options.q ?? "").trim();
  const qLower = rawQuery.toLowerCase();
  const normalizedPj = normalizeProxyjobIdSearch(rawQuery);
  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 250);

  const looksLikePiiQuery =
    rawQuery.length > 0 &&
    !isProxyjobIdSearchQuery(rawQuery) &&
    (rawQuery.includes("@") || /^\+?\d[\d\s-]{5,}$/.test(rawQuery));
  if (looksLikePiiQuery && !includePii) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Votre rôle ne permet pas la recherche par e-mail ou téléphone. Utilisez l'identifiant PJ-XXXXXXXX ou le nom.",
      403
    );
  }

  let targetDocs: FirebaseFirestore.QueryDocumentSnapshot[] | null = null;
  if (normalizedPj) {
    const pjSnap = await deps.db.collection("proxyjobIds").doc(normalizedPj).get();
    if (pjSnap.exists) {
      const targetUid = String((pjSnap.data() as Record<string, unknown>)?.uid ?? "").trim();
      if (targetUid) {
        const uDoc = await deps.db.collection("users").doc(targetUid).get();
        if (uDoc.exists) {
          const [artDoc] = await Promise.all([
            deps.db.collection("artisanProfiles").doc(targetUid).get(),
          ]);
          const d = uDoc.data() as Record<string, unknown>;
          const art = artDoc.exists ? (artDoc.data() as Record<string, unknown>) : undefined;
          const spaces = Array.isArray(d.spaces) ? (d.spaces as string[]) : ["client"];
          const suspendedUntilMs = parseDateMs(d.suspendedUntil);
          const isSuspActive =
            d.suspended === true && (suspendedUntilMs === null || suspendedUntilMs > Date.now());
          const status = d.deletedPermanent === true
            ? "deleted"
            : d.banned === true
              ? "banned"
              : isSuspActive
                ? "suspended"
                : "active";

          const matchRole =
            !options.roleFilter ||
            options.roleFilter === "all" ||
            (options.roleFilter === "multi"
              ? spaces.includes("client") && spaces.includes("artisan")
              : spaces.includes(options.roleFilter));
          const matchStatus =
            !options.statusFilter || options.statusFilter === "all" || status === options.statusFilter;

          if (matchRole && matchStatus) {
            return {
              includePii,
              totalMatched: 1,
              users: [
                {
                  uid: uDoc.id,
                  proxyjobId: readProxyjobId(d) ?? normalizedPj,
                  name: String(d.name ?? "Utilisateur"),
                  city: typeof d.city === "string" ? d.city : "",
                  spaces,
                  status,
                  suspensionReason: typeof d.suspensionReason === "string" ? d.suspensionReason : null,
                  suspendedUntil: typeof d.suspendedUntil === "string" ? d.suspendedUntil : null,
                  email: includePii && typeof d.email === "string" ? d.email : null,
                  phone: includePii && typeof d.phone === "string" ? d.phone : null,
                  completedJobs: typeof art?.completedJobs === "number" ? art.completedJobs : 0,
                  rating: typeof art?.rating === "number" ? art.rating : null,
                  createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
                },
              ],
            };
          }
          return { includePii, totalMatched: 0, users: [] };
        }
      }
    }
  }

  const [usersSnap, artSnap] = await Promise.all([
    deps.db.collection("users").limit(500).get(),
    deps.db.collection("artisanProfiles").limit(500).get(),
  ]);
  targetDocs = usersSnap.docs;

  const artMap = new Map<string, Record<string, unknown>>();
  for (const a of artSnap.docs) artMap.set(a.id, a.data() as Record<string, unknown>);

  const nowMs = Date.now();
  const rows = [];
  for (const doc of targetDocs) {
    const d = doc.data() as Record<string, unknown>;
    const pjId = readProxyjobId(d);
    const spaces = Array.isArray(d.spaces) ? (d.spaces as string[]) : ["client"];
    const suspendedUntilMs = parseDateMs(d.suspendedUntil);
    const isSuspActive =
      d.suspended === true && (suspendedUntilMs === null || suspendedUntilMs > nowMs);
    const status = d.deletedPermanent === true
      ? "deleted"
      : d.banned === true
        ? "banned"
        : isSuspActive
          ? "suspended"
          : "active";

    if (options.roleFilter && options.roleFilter !== "all") {
      if (options.roleFilter === "multi" && !(spaces.includes("client") && spaces.includes("artisan"))) {
        continue;
      } else if (options.roleFilter !== "multi" && !spaces.includes(options.roleFilter)) {
        continue;
      }
    }
    if (options.statusFilter && options.statusFilter !== "all" && status !== options.statusFilter) {
      continue;
    }

    if (rawQuery) {
      const name = String(d.name ?? "").toLowerCase();
      const city = String(d.city ?? "").toLowerCase();
      const email = includePii ? String(d.email ?? "").toLowerCase() : "";
      const phone = includePii ? String(d.phone ?? "").toLowerCase() : "";
      const pjDigits = pjId ? pjId.replace(/^PJ-/i, "") : "";
      const qDigits = rawQuery.replace(/^PJ-/i, "").trim();
      const pjMatch = normalizedPj
        ? pjId === normalizedPj
        : Boolean(pjId && (pjId.toLowerCase().includes(qLower) || (qDigits.length >= 2 && pjDigits.includes(qDigits))));
      const textMatch =
        pjMatch ||
        doc.id.toLowerCase() === qLower ||
        name.includes(qLower) ||
        city.includes(qLower) ||
        (includePii && (email.includes(qLower) || phone.includes(qLower)));
      if (!textMatch) continue;
    }

    const art = artMap.get(doc.id);
    rows.push({
      uid: doc.id,
      proxyjobId: pjId,
      name: String(d.name ?? "Utilisateur"),
      city: typeof d.city === "string" ? d.city : "",
      spaces,
      status,
      suspensionReason: typeof d.suspensionReason === "string" ? d.suspensionReason : null,
      suspendedUntil: typeof d.suspendedUntil === "string" ? d.suspendedUntil : null,
      email: includePii && typeof d.email === "string" ? d.email : null,
      phone: includePii && typeof d.phone === "string" ? d.phone : null,
      completedJobs: typeof art?.completedJobs === "number" ? art.completedJobs : 0,
      rating: typeof art?.rating === "number" ? art.rating : null,
      createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
    });
  }

  return {
    includePii,
    totalMatched: rows.length,
    users: rows.slice(0, limitCount),
  };
}

export async function getAdminUserDetail(
  actor: VerifiedAdminContext,
  targetUid: string,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "users.read");
  const uid = targetUid.trim();
  if (!uid) throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant utilisateur requis.", 400);

  const includePii = hasAdminPermission(actor.role, "users.read_pii");
  const canReadFinance = hasAdminPermission(actor.role, "finance.read");
  const canReadAudit = hasAdminPermission(actor.role, "audit.read");

  const [userSnap, artSnap, offersClientSnap, offersArtSnap, reportsTargetSnap, walletSnap, auditSnap] =
    await Promise.all([
      deps.db.collection("users").doc(uid).get(),
      deps.db.collection("artisanProfiles").doc(uid).get(),
      deps.db.collection("offers").where("clientId", "==", uid).get(),
      deps.db.collection("offers").where("acceptedArtisanId", "==", uid).get(),
      deps.db.collection("reports").where("reportedId", "==", uid).get(),
      canReadFinance ? deps.db.collection("creditWallets").doc(uid).get() : Promise.resolve(null),
      canReadAudit
        ? deps.db.collection(ADMIN_AUDIT_LOGS_COLLECTION).where("targetId", "==", uid).get()
        : Promise.resolve(null),
    ]);

  if (!userSnap.exists) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Utilisateur introuvable.", 404);
  }

  const d = userSnap.data() as Record<string, unknown>;
  const rawArt = artSnap.exists ? (artSnap.data() as Record<string, unknown>) : null;
  const sanitizedArt = rawArt
    ? {
        activity: typeof rawArt.activity === "string" ? rawArt.activity : "",
        entityType: typeof rawArt.entityType === "string" ? rawArt.entityType : "particulier",
        companyName: typeof rawArt.companyName === "string" ? rawArt.companyName : "",
        description: typeof rawArt.description === "string" ? rawArt.description : "",
        completedJobs: typeof rawArt.completedJobs === "number" ? rawArt.completedJobs : 0,
        visible: rawArt.visible !== false,
      }
    : null;

  return {
    includePii,
    user: {
      uid,
      proxyjobId: readProxyjobId(d),
      name: String(d.name ?? "Utilisateur"),
      city: typeof d.city === "string" ? d.city : "",
      bio: typeof d.bio === "string" ? d.bio : "",
      spaces: Array.isArray(d.spaces) ? d.spaces : ["client"],
      email: includePii && typeof d.email === "string" ? d.email : null,
      phone: includePii && typeof d.phone === "string" ? d.phone : null,
      suspended: d.suspended === true,
      banned: d.banned === true,
      deletedPermanent: d.deletedPermanent === true,
      suspensionReason: typeof d.suspensionReason === "string" ? d.suspensionReason : null,
      suspendedUntil: typeof d.suspendedUntil === "string" ? d.suspendedUntil : null,
      createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
    },
    artisanProfile: sanitizedArt,
    offersAsClientCount: offersClientSnap.size,
    offersAsArtisanCount: offersArtSnap.size,
    reportsAgainstCount: reportsTargetSnap.size,
    wallet: walletSnap && walletSnap.exists ? walletSnap.data() : null,
    auditHistory: auditSnap ? auditSnap.docs.map((x) => x.data()) : [],
  };
}

export type UserModerationAction =
  | "warn"
  | "suspend"
  | "reactivate"
  | "ban"
  | "delete_permanent";

async function syncAuthDisableOrPropagate(
  auth: AdminServerDeps["auth"],
  uid: string,
  disabled: boolean
): Promise<void> {
  if (!auth.updateUser) return;
  try {
    await auth.updateUser(uid, { disabled });
  } catch (err) {
    if (getFirebaseErrorCode(err) !== "auth/user-not-found") {
      throw err;
    }
  }
}

export async function moderateUserAccountSecure(
  actor: VerifiedAdminContext,
  params: {
    targetUid: string;
    action: UserModerationAction;
    reason: string;
    suspendHours?: number;
    confirmationPhrase?: string;
    ipAddress?: string | null;
    nowSec?: number;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  const permByAction: Record<UserModerationAction, AdminPermission> = {
    warn: "users.warn",
    suspend: "users.suspend",
    reactivate: "users.reactivate",
    ban: "users.ban",
    delete_permanent: "users.delete_permanent",
  };
  const requiredPerm = permByAction[params.action];
  if (!requiredPerm) {
    throw new AdminSecurityError("INVALID_INPUT", "Action utilisateur non supportée.", 400);
  }
  assertPerm(actor, requiredPerm);

  if (params.action === "ban" || params.action === "delete_permanent") {
    const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
    if (nowSec - actor.authTimeSec > ADMIN_REAUTH_MAX_AGE_SEC) {
      throw new AdminSecurityError(
        "REAUTH_REQUIRED",
        "Cette action critique (bannissement ou suppression définitive) exige une réauthentification récente (< 5 minutes).",
        401
      );
    }
  }

  const targetUid = params.targetUid.trim();
  if (!targetUid) throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant cible manquant.", 400);
  if (targetUid === actor.uid) {
    throw new AdminSecurityError("CANNOT_MODERATE_ADMIN", "Auto-modération interdite.", 409);
  }

  const reason = validateAdminActionReason(params.reason);

  if (
    params.action === "delete_permanent" &&
    params.confirmationPhrase !== `DELETE_PERMANENT_USER_${targetUid}`
  ) {
    throw new AdminSecurityError(
      "CONFIRMATION_REQUIRED",
      `Confirmation explicite requise : DELETE_PERMANENT_USER_${targetUid}`,
      400
    );
  }

  const [userSnap, adminRegSnap] = await Promise.all([
    deps.db.collection("users").doc(targetUid).get(),
    deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).get(),
  ]);

  if (!userSnap.exists) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Compte utilisateur introuvable.", 404);
  }

  const regData = adminRegSnap.exists ? (adminRegSnap.data() as Record<string, unknown>) : null;
  if (regData && regData.status === "active") {
    throw new AdminSecurityError(
      "CANNOT_MODERATE_ADMIN",
      "Ce compte dispose d'un rôle administratif actif. Utilisez d'abord la gestion des administrateurs.",
      409
    );
  }

  const prev = userSnap.data() as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  const nextData: Record<string, unknown> = { ...prev };
  const [artSnap, pubSnap] = await Promise.all([
    deps.db.collection("artisanProfiles").doc(targetUid).get(),
    deps.db.collection("publicUsers").doc(targetUid).get(),
  ]);

  let suspendedUntilIso: string | null = null;
  if (params.action === "suspend" && typeof params.suspendHours === "number" && Number.isFinite(params.suspendHours) && params.suspendHours > 0) {
    const cappedHours = Math.min(Math.round(params.suspendHours), 24 * 365);
    suspendedUntilIso = new Date(Date.now() + cappedHours * 3600 * 1000).toISOString();
  }

  if (params.action === "warn") {
    nextData.warningCount = (typeof prev.warningCount === "number" ? prev.warningCount : 0) + 1;
    nextData.lastWarningReason = reason;
    nextData.lastWarningAt = nowIso;
  } else if (params.action === "suspend") {
    nextData.suspended = true;
    nextData.suspendedUntil = suspendedUntilIso;
    nextData.suspensionReason = reason;
    nextData.suspendedAt = nowIso;
    nextData.moderatedBy = actor.uid;
    await syncAuthDisableOrPropagate(deps.auth, targetUid, true);
    await deps.auth.revokeRefreshTokens(targetUid).catch(() => undefined);
    await revokeAllServerMfaSessionsForUid(targetUid, { db: deps.db }).catch(() => undefined);
    await clearPresenceBestEffort(targetUid);
  } else if (params.action === "reactivate") {
    if (prev.deletedPermanent === true) {
      throw new AdminSecurityError(
        "INVALID_INPUT",
        "Un compte supprimé définitivement et anonymisé ne peut pas être réactivé.",
        409
      );
    }
    nextData.suspended = false;
    nextData.banned = false;
    nextData.suspendedUntil = null;
    nextData.suspensionReason = null;
    nextData.reactivatedAt = nowIso;
    nextData.moderatedBy = actor.uid;
    await syncAuthDisableOrPropagate(deps.auth, targetUid, false);
  } else if (params.action === "ban") {
    nextData.suspended = true;
    nextData.banned = true;
    nextData.suspendedUntil = null;
    nextData.suspensionReason = reason;
    nextData.bannedAt = nowIso;
    nextData.moderatedBy = actor.uid;
    await syncAuthDisableOrPropagate(deps.auth, targetUid, true);
    await deps.auth.revokeRefreshTokens(targetUid).catch(() => undefined);
    await revokeAllServerMfaSessionsForUid(targetUid, { db: deps.db }).catch(() => undefined);
    await clearPresenceBestEffort(targetUid);
  } else if (params.action === "delete_permanent") {
    // Anonymisation irréversible du profil tout en préservant l'UUID, les historiques financiers et preuves de litige
    nextData.name = "Compte supprimé";
    nextData.email = null;
    nextData.phone = null;
    nextData.bio = null;
    nextData.avatar = null;
    nextData.city = "";
    nextData.lat = null;
    nextData.lng = null;
    nextData.suspended = true;
    nextData.banned = true;
    nextData.suspendedUntil = null;
    nextData.deletedPermanent = true;
    nextData.deletedAt = nowIso;
    nextData.suspensionReason = reason;
    nextData.moderatedBy = actor.uid;
    await syncAuthDisableOrPropagate(deps.auth, targetUid, true);
    await deps.auth.revokeRefreshTokens(targetUid).catch(() => undefined);
    await revokeAllServerMfaSessionsForUid(targetUid, { db: deps.db }).catch(() => undefined);
    await clearPresenceBestEffort(targetUid);
  }

  const batch = typeof deps.db.batch === "function" ? deps.db.batch() : null;
  const userRef = deps.db.collection("users").doc(targetUid);
  const artRef = deps.db.collection("artisanProfiles").doc(targetUid);
  const pubRef = deps.db.collection("publicUsers").doc(targetUid);

  const writeDoc = async (ref: FirebaseFirestore.DocumentReference, data: Record<string, unknown>) => {
    if (batch) batch.set(ref, data);
    else await ref.set(data);
  };

  await writeDoc(userRef, nextData);

  if (artSnap.exists) {
    const prevArt = artSnap.data() as Record<string, unknown>;
    const cleanedPrevArt = { ...prevArt };
    delete cleanedPrevArt.bio;
    if (params.action === "suspend" || params.action === "ban") {
      await writeDoc(artRef, {
        ...cleanedPrevArt,
        visible: false,
        availableNow: false,
      });
    } else if (params.action === "reactivate") {
      await writeDoc(artRef, {
        ...cleanedPrevArt,
        visible: true,
        availableNow: true,
      });
    } else if (params.action === "delete_permanent") {
      await writeDoc(artRef, {
        ...cleanedPrevArt,
        name: "Compte supprimé",
        avatar: "",
        city: "",
        companyName: "",
        description: "",
        lat: null,
        lng: null,
        visible: false,
        availableNow: false,
      });
    }
  }

  if (pubSnap.exists) {
    const prevPub = pubSnap.data() as Record<string, unknown>;
    if (params.action === "suspend" || params.action === "ban") {
      await writeDoc(pubRef, { ...prevPub, visible: false, updatedAt: nowIso });
    } else if (params.action === "reactivate") {
      await writeDoc(pubRef, { ...prevPub, visible: true, updatedAt: nowIso });
    } else if (params.action === "delete_permanent") {
      await writeDoc(pubRef, {
        id: targetUid,
        proxyjob_id: prevPub.proxyjob_id ?? readProxyjobId(prev) ?? "",
        name: "Compte supprimé",
        city: null,
        avatar: null,
        isClient: false,
        isArtisan: false,
        visible: false,
        updatedAt: nowIso,
      });
    }
  }

  if (params.action === "ban" || params.action === "delete_permanent") {
    const openClientOffers = await deps.db
      .collection("offers")
      .where("clientId", "==", targetUid)
      .where("status", "==", "open")
      .get();
    for (const offerDoc of openClientOffers.docs) {
      await writeDoc(offerDoc.ref, {
        ...(offerDoc.data() as Record<string, unknown>),
        status: "cancelled_by_admin",
        adminCancelReason: reason,
        moderatedBy: actor.uid,
        moderatedAt: nowIso,
      });
    }
  }

  if (batch) {
    await batch.commit();
  }

  if (params.action === "warn" || params.action === "suspend" || params.action === "reactivate") {
    const title =
      params.action === "warn"
        ? "Avertissement de modération"
        : params.action === "suspend"
          ? suspendedUntilIso
            ? `Compte suspendu temporairement jusqu'au ${suspendedUntilIso.slice(0, 10)}`
            : "Compte temporairement suspendu"
          : "Compte réactivé";
    await deps.db
      .collection("notifications")
      .doc()
      .set({
        userId: targetUid,
        senderId: actor.uid,
        type: "system",
        content: `${title} : ${reason}`.slice(0, 480),
        link: "/profil",
        read: false,
        createdAt: nowIso,
      })
      .catch(() => undefined);
  }

  const auditActionMap = {
    warn: "users.warn",
    suspend: "users.suspend",
    reactivate: "users.reactivate",
    ban: "users.ban",
    delete_permanent: "users.delete_permanent",
  } as const;

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: auditActionMap[params.action],
      targetType: "user_account",
      targetId: targetUid,
      previousValue: {
        suspended: prev.suspended === true,
        banned: prev.banned === true,
        deletedPermanent: prev.deletedPermanent === true,
      },
      newValue: {
        suspended: nextData.suspended === true,
        suspendedUntil: suspendedUntilIso,
        banned: nextData.banned === true,
        deletedPermanent: nextData.deletedPermanent === true,
      },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return { ok: true, targetUid, action: params.action, auditLogId };
}

// ---------------------------------------------------------------------------
// MODULE 3 : SIGNALEMENTS ET MODÉRATION
// ---------------------------------------------------------------------------

export async function listAdminReports(
  actor: VerifiedAdminContext,
  options: { status?: string; q?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "reports.read");
  const snap = await deps.db.collection("reports").limit(500).get();
  const qRaw = (options.q ?? "").trim();
  const qLower = qRaw.toLowerCase();
  const qPj = normalizeProxyjobIdSearch(qRaw);
  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 250);

  const countByReported = new Map<string, number>();
  const missingUidLookups = new Set<string>();
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    const rid = String(data.reportedId ?? "");
    const rtr = String(data.reporterId ?? "");
    if (rid) countByReported.set(rid, (countByReported.get(rid) ?? 0) + 1);
    if (rid && !data.reportedProxyjobId) missingUidLookups.add(rid);
    if (rtr && !data.reporterProxyjobId) missingUidLookups.add(rtr);
  }

  const resolvedPjByUid = new Map<string, string>();
  if (missingUidLookups.size > 0) {
    await Promise.all(
      Array.from(missingUidLookups).slice(0, 100).map(async (uid) => {
        const uSnap = await deps.db.collection("users").doc(uid).get();
        if (uSnap.exists) {
          const pj = readProxyjobId(uSnap.data() as Record<string, unknown>);
          if (pj) resolvedPjByUid.set(uid, pj);
        }
      })
    );
  }

  const items = [];
  for (const doc of snap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const rawStatus = String(d.status ?? "nouveau");
    const normalizedStatus = rawStatus === "open" ? "nouveau" : rawStatus;
    if (options.status && options.status !== "all" && normalizedStatus !== options.status) {
      continue;
    }

    const reporterId = String(d.reporterId ?? "");
    const reportedId = String(d.reportedId ?? "");
    const reporterPj =
      (typeof d.reporterProxyjobId === "string" && d.reporterProxyjobId) ||
      resolvedPjByUid.get(reporterId) ||
      null;
    const reportedPj =
      (typeof d.reportedProxyjobId === "string" && d.reportedProxyjobId) ||
      resolvedPjByUid.get(reportedId) ||
      null;
    const reason = String(d.reason ?? "");
    if (qRaw) {
      const qDigits = qRaw.replace(/^PJ-/i, "").trim();
      const matchPj = qPj
        ? reporterPj === qPj || reportedPj === qPj
        : Boolean(
            (reporterPj && (reporterPj.toLowerCase().includes(qLower) || (qDigits.length >= 2 && reporterPj.includes(qDigits)))) ||
            (reportedPj && (reportedPj.toLowerCase().includes(qLower) || (qDigits.length >= 2 && reportedPj.includes(qDigits))))
          );
      if (
        !matchPj &&
        reporterId.toLowerCase() !== qLower &&
        reportedId.toLowerCase() !== qLower &&
        !reason.toLowerCase().includes(qLower) &&
        !doc.id.toLowerCase().includes(qLower)
      ) {
        continue;
      }
    }

    items.push({
      id: doc.id,
      reporterId,
      reporterProxyjobId: reporterPj,
      reportedId,
      reportedProxyjobId: reportedPj,
      reason,
      evidenceUrls: extractSafeEvidenceUrls(d.evidenceUrls),
      status: normalizedStatus,
      decisionReason: typeof d.decisionReason === "string" ? d.decisionReason : null,
      internalNotes: Array.isArray(d.internalNotes) ? d.internalNotes : [],
      reportedTotalReports: countByReported.get(reportedId) ?? 1,
      createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
      updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : null,
    });
  }

  items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
  return { totalMatched: items.length, reports: items.slice(0, limitCount) };
}

const ALLOWED_REPORT_STATUSES = [
  "nouveau",
  "en_examen",
  "en_attente",
  "resolu",
  "rejete",
] as const;

export type AdminReportStatus = (typeof ALLOWED_REPORT_STATUSES)[number];

export async function updateAdminReportSecure(
  actor: VerifiedAdminContext,
  params: {
    reportId: string;
    nextStatus?: AdminReportStatus;
    decisionReason: string;
    internalNote?: string;
    actionOnReported?: "none" | "warn" | "suspend";
    ipAddress?: string | null;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  const reportId = params.reportId.trim();
  if (!reportId) throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Identifiant du signalement manquant.", 400);

  if (params.nextStatus && !(ALLOWED_REPORT_STATUSES as readonly string[]).includes(params.nextStatus)) {
    throw new AdminSecurityError("INVALID_INPUT", "Statut de signalement invalide.", 400);
  }

  const isResolve = params.nextStatus === "resolu" || params.nextStatus === "rejete";
  assertPerm(actor, isResolve ? "reports.resolve" : "reports.review");

  if (params.actionOnReported === "warn") assertPerm(actor, "users.warn");
  if (params.actionOnReported === "suspend") assertPerm(actor, "users.suspend");

  const reason = validateAdminActionReason(params.decisionReason);
  const reportRef = deps.db.collection("reports").doc(reportId);
  const snap = await reportRef.get();
  if (!snap.exists) {
    throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Signalement introuvable.", 404);
  }

  const prev = snap.data() as Record<string, unknown>;
  const prevStatus = String(prev.status ?? "nouveau");
  const nextStatus = params.nextStatus ?? (prevStatus === "open" ? "en_examen" : prevStatus);
  const nowIso = new Date().toISOString();

  // Exécuter d'abord la sanction éventuelle (fail-closed) avant de modifier le signalement
  if (params.actionOnReported && params.actionOnReported !== "none") {
    const reportedUid = String(prev.reportedId ?? "");
    if (!reportedUid) {
      throw new AdminSecurityError("TARGET_NOT_FOUND", "Utilisateur signalé manquant.", 400);
    }
    await moderateUserAccountSecure(
      actor,
      {
        targetUid: reportedUid,
        action: params.actionOnReported,
        reason: `[Signalement ${reportId}] ${reason}`,
        ipAddress: params.ipAddress,
      },
      deps
    );
  }

  const notes = Array.isArray(prev.internalNotes) ? [...prev.internalNotes] : [];
  const cleanNote = sanitizeUserText(params.internalNote, 800);
  if (cleanNote) {
    notes.push({
      authorUid: actor.uid,
      authorRole: actor.role,
      note: cleanNote,
      createdAt: nowIso,
    });
  }

  await reportRef.set({
    ...prev,
    status: nextStatus,
    decisionReason: reason,
    internalNotes: notes,
    reviewedBy: actor.uid,
    updatedAt: nowIso,
  });

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "reports.update",
      targetType: "report",
      targetId: reportId,
      previousValue: { status: prevStatus },
      newValue: {
        status: nextStatus,
        actionOnReported: params.actionOnReported ?? "none",
        addedNote: Boolean(cleanNote),
      },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return { ok: true, reportId, status: nextStatus, auditLogId };
}

// ---------------------------------------------------------------------------
// MODULE 4 : GESTION DES PRESTATIONS (RESPECT VALIDATION CLIENT)
// ---------------------------------------------------------------------------

export async function listAdminOffers(
  actor: VerifiedAdminContext,
  options: { status?: string; suspiciousOnly?: boolean; q?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "offers.read");
  const snap = await deps.db.collection("offers").limit(500).get();
  const qRaw = (options.q ?? "").trim();
  const qLower = qRaw.toLowerCase();
  const qPj = normalizeProxyjobIdSearch(qRaw);
  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 250);

  const items = [];
  for (const doc of snap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const status = String(d.status ?? "open");
    if (options.status && options.status !== "all" && status !== options.status) continue;

    const clientId = String(d.clientId ?? "");
    const acceptedArtisanId = typeof d.acceptedArtisanId === "string" ? d.acceptedArtisanId : null;
    const budget = typeof d.budget === "number" ? d.budget : null;
    const signals: string[] = [];
    if (acceptedArtisanId && acceptedArtisanId === clientId) signals.push("SELF_ATTRIBUTION");
    if (budget !== null && budget >= 50_000_000) signals.push("HIGH_BUDGET_ANOMALY");
    if (d.flaggedSuspicious === true) signals.push("ADMIN_FLAGGED");
    if (options.suspiciousOnly && signals.length === 0) continue;

    const clientPj = typeof d.clientProxyjobId === "string" ? d.clientProxyjobId : null;
    const artisanPj = typeof d.acceptedArtisanProxyjobId === "string" ? d.acceptedArtisanProxyjobId : null;
    const title = String(d.title ?? "");
    if (qRaw) {
      const qDigits = qRaw.replace(/^PJ-/i, "").trim();
      const pjHit = qPj
        ? clientPj === qPj || artisanPj === qPj
        : Boolean(
            (clientPj && (clientPj.toLowerCase().includes(qLower) || (qDigits.length >= 2 && clientPj.includes(qDigits)))) ||
            (artisanPj && (artisanPj.toLowerCase().includes(qLower) || (qDigits.length >= 2 && artisanPj.includes(qDigits))))
          );
      if (
        !pjHit &&
        clientId.toLowerCase() !== qLower &&
        acceptedArtisanId?.toLowerCase() !== qLower &&
        !title.toLowerCase().includes(qLower) &&
        !doc.id.toLowerCase().includes(qLower)
      ) {
        continue;
      }
    }

    items.push({
      id: doc.id,
      title,
      category: typeof d.category === "string" ? d.category : "",
      city: typeof d.city === "string" ? d.city : "",
      budget,
      status,
      clientId,
      clientProxyjobId: clientPj,
      acceptedArtisanId,
      acceptedArtisanProxyjobId: artisanPj,
      flaggedSuspicious: d.flaggedSuspicious === true,
      suspiciousSignals: signals,
      createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
    });
  }

  items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
  return { totalMatched: items.length, offers: items.slice(0, limitCount) };
}

export async function moderateOfferSecure(
  actor: VerifiedAdminContext,
  params: {
    offerId: string;
    action: "flag_suspicious" | "unflag_suspicious" | "cancel_by_admin" | "complete";
    reason: string;
    ipAddress?: string | null;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "offers.moderate");

  // Règle impérative du cahier des charges : l'administrateur ne peut jamais valider/attribuer arbitrairement une prestation terminée.
  if (params.action === "complete") {
    throw new AdminSecurityError(
      "ADMIN_CANNOT_COMPLETE_OFFER",
      "Interdit : seul le client peut valider une prestation comme terminée.",
      403
    );
  }

  if (
    params.action !== "flag_suspicious" &&
    params.action !== "unflag_suspicious" &&
    params.action !== "cancel_by_admin"
  ) {
    throw new AdminSecurityError("INVALID_INPUT", "Action de modération d'offre non valide.", 400);
  }

  const offerId = params.offerId.trim();
  if (!offerId) throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Identifiant d'offre manquant.", 400);
  const reason = validateAdminActionReason(params.reason);

  const ref = deps.db.collection("offers").doc(offerId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Prestation ou demande introuvable.", 404);
  }

  const prev = snap.data() as Record<string, unknown>;
  if (params.action === "cancel_by_admin" && prev.status === "completed") {
    throw new AdminSecurityError(
      "INVALID_INPUT",
      "Une prestation déjà terminée et validée par le client ne peut pas être annulée.",
      409
    );
  }

  const nowIso = new Date().toISOString();
  const nextData: Record<string, unknown> = { ...prev, moderatedBy: actor.uid, moderatedAt: nowIso };

  if (params.action === "flag_suspicious") {
    nextData.flaggedSuspicious = true;
    nextData.suspiciousReason = reason;
  } else if (params.action === "unflag_suspicious") {
    nextData.flaggedSuspicious = false;
    nextData.suspiciousReason = null;
  } else {
    nextData.status = "cancelled_by_admin";
    nextData.adminCancelReason = reason;
  }

  await ref.set(nextData);

  if (params.action === "cancel_by_admin") {
    const propsSnap = await deps.db
      .collection("proposals")
      .where("offerId", "==", offerId)
      .get();
    for (const pDoc of propsSnap.docs) {
      const pData = pDoc.data() as Record<string, unknown>;
      if (pData.status === "pending" || pData.status === "accepted") {
        await pDoc.ref.set({ ...pData, status: "declined", cancelledAtIso: nowIso });
      }
    }
    const clientId = String(prev.clientId ?? "");
    const title = String(prev.title ?? "Prestation");
    if (clientId) {
      await deps.db.collection("notifications").doc().set({
        userId: clientId,
        senderId: actor.uid,
        type: "offer",
        content: `Votre demande « ${title} » a été annulée par la modération : ${reason}`.slice(0, 480),
        link: "/client/offres",
        read: false,
        createdAt: nowIso,
      }).catch(() => undefined);
    }
    const artisanId = typeof prev.acceptedArtisanId === "string" ? prev.acceptedArtisanId : "";
    if (artisanId) {
      await deps.db.collection("notifications").doc().set({
        userId: artisanId,
        senderId: actor.uid,
        type: "offer",
        content: `La prestation « ${title} » a été annulée par la modération : ${reason}`.slice(0, 480),
        link: "/artisan/offres",
        read: false,
        createdAt: nowIso,
      }).catch(() => undefined);
    }
  }

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "offers.moderate",
      targetType: "offer",
      targetId: offerId,
      previousValue: {
        status: prev.status ?? "open",
        flaggedSuspicious: prev.flaggedSuspicious === true,
      },
      newValue: {
        status: nextData.status ?? prev.status ?? "open",
        flaggedSuspicious: nextData.flaggedSuspicious === true,
      },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return { ok: true, offerId, action: params.action, auditLogId };
}

// ---------------------------------------------------------------------------
// MODULE 8 : JOURNAL D'AUDIT AVEC CONTRÔLE D'INTÉGRITÉ
// ---------------------------------------------------------------------------

export async function listAdminAuditLogs(
  actor: VerifiedAdminContext,
  options: { action?: string; adminUid?: string; targetId?: string; outcome?: string; q?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "audit.read");
  const snap = await deps.db.collection(ADMIN_AUDIT_LOGS_COLLECTION).limit(400).get();
  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 300);
  const canReadFinance = hasAdminPermission(actor.role, "finance.read");
  const canReadPiiOrTeam =
    hasAdminPermission(actor.role, "users.read_pii") ||
    hasAdminPermission(actor.role, "admin.team_read");
  const qRaw = (options.q ?? "").trim();
  const qLower = qRaw.toLowerCase();
  const qPj = normalizeProxyjobIdSearch(qRaw);

  const logs = [];
  for (const doc of snap.docs) {
    const d = doc.data() as Record<string, unknown>;
    if (options.action && d.action !== options.action) continue;
    if (options.adminUid && d.adminUid !== options.adminUid) continue;
    if (options.targetId && d.targetId !== options.targetId) continue;
    if (options.outcome && d.outcome !== options.outcome) continue;

    if (qRaw) {
      const aPj = typeof d.adminProxyjobId === "string" ? d.adminProxyjobId : null;
      const aUid = String(d.adminUid ?? "").toLowerCase();
      const tId = String(d.targetId ?? "").toLowerCase();
      const rsn = String(d.reason ?? "").toLowerCase();
      const act = String(d.action ?? "").toLowerCase();
      const pjHit = qPj ? aPj === qPj : aPj?.toLowerCase().includes(qLower) ?? false;
      if (!pjHit && !aUid.includes(qLower) && !tId.includes(qLower) && !rsn.includes(qLower) && !act.includes(qLower)) {
        continue;
      }
    }

    const isLegacySha = d.integrityAlgorithm === "sha256";
    const recomputed = computeAuditIntegrityHash(
      {
        adminUid: d.adminUid,
        adminEmail: d.adminEmail,
        adminProxyjobId: d.adminProxyjobId,
        adminRole: d.adminRole,
        action: d.action,
        targetType: d.targetType,
        targetId: d.targetId,
        previousValue: d.previousValue ?? null,
        newValue: d.newValue ?? null,
        reason: d.reason,
        outcome: d.outcome,
        ipAddress: d.ipAddress ?? null,
        errorCode: d.errorCode ?? null,
        occurredAtIso: d.occurredAtIso,
      },
      { allowLegacySha256: isLegacySha }
    );

    const integrityValid =
      typeof d.integrityHash === "string" &&
      d.integrityAlgorithm === recomputed.algorithm &&
      d.integrityHash === recomputed.digest;

    const actionStr = String(d.action ?? "");
    const isSensitiveFinanceOrConfig =
      actionStr.startsWith("finance.") || actionStr.startsWith("config.");
    const redactValues = !canReadFinance && isSensitiveFinanceOrConfig;
    const showAdminEmail = canReadPiiOrTeam || d.adminUid === actor.uid;

    logs.push({
      id: doc.id,
      adminUid: String(d.adminUid ?? ""),
      adminEmail: showAdminEmail && typeof d.adminEmail === "string" ? d.adminEmail : null,
      adminProxyjobId: typeof d.adminProxyjobId === "string" ? d.adminProxyjobId : null,
      adminRole: String(d.adminRole ?? ""),
      action: actionStr,
      targetType: String(d.targetType ?? ""),
      targetId: String(d.targetId ?? ""),
      previousValue: redactValues ? { redacted: true } : d.previousValue ?? null,
      newValue: redactValues ? { redacted: true } : d.newValue ?? null,
      reason: String(d.reason ?? ""),
      outcome: String(d.outcome ?? ""),
      errorCode: typeof d.errorCode === "string" ? d.errorCode : null,
      occurredAtIso: typeof d.occurredAtIso === "string" ? d.occurredAtIso : "",
      integrityValid,
      integrityAlgorithm: typeof d.integrityAlgorithm === "string" ? d.integrityAlgorithm : "unknown",
    });
  }

  logs.sort((a, b) => (b.occurredAtIso > a.occurredAtIso ? 1 : -1));
  return { totalMatched: logs.length, logs: logs.slice(0, limitCount) };
}

// ---------------------------------------------------------------------------
// MODULE AVIS, RECOMMANDATIONS & BUGS (`appFeedback`)
// ---------------------------------------------------------------------------

const VALID_FEEDBACK_KINDS = new Set(["avis", "recommandation", "bug"]);
const VALID_FEEDBACK_STATUSES = new Set(["nouveau", "en_examen", "planifie", "resolu", "archive"]);

export async function listAdminFeedback(
  actor: VerifiedAdminContext,
  options: { kind?: string; status?: string; q?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "reports.read");
  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 250);
  const kindFilter = options.kind && VALID_FEEDBACK_KINDS.has(options.kind) ? options.kind : "";
  const statusFilter =
    options.status && VALID_FEEDBACK_STATUSES.has(options.status) ? options.status : "";
  const rawQ = (options.q ?? "").trim();
  const qLower = rawQ.toLowerCase();
  const qPj = normalizeProxyjobIdSearch(rawQ);

  const snap = await deps.db.collection("appFeedback").limit(500).get();

  let nouveauxCount = 0;
  let bugsCount = 0;
  let recosCount = 0;
  let avisCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  const items: Array<Record<string, unknown>> = [];

  for (const doc of snap.docs) {
    const d = doc.data() as Record<string, unknown>;
    const kind = String(d.kind ?? "avis");
    const status = String(d.status ?? "nouveau");
    const rating = typeof d.rating === "number" && d.rating >= 1 && d.rating <= 5 ? d.rating : null;

    if (status === "nouveau") nouveauxCount++;
    if (kind === "bug") bugsCount++;
    else if (kind === "recommandation") recosCount++;
    else avisCount++;
    if (rating !== null) {
      ratingSum += rating;
      ratingCount++;
    }

    if (kindFilter && kind !== kindFilter) continue;
    if (statusFilter && status !== statusFilter) continue;

    if (rawQ) {
      const userPj = typeof d.userProxyjobId === "string" ? d.userProxyjobId : "";
      const hay = `${d.title ?? ""} ${d.message ?? ""} ${d.userName ?? ""} ${d.page ?? ""}`.toLowerCase();
      const pjHit = qPj ? userPj === qPj : userPj.toLowerCase().includes(qLower);
      if (!pjHit && !hay.includes(qLower)) continue;
    }

    items.push({
      id: doc.id,
      userId: String(d.userId ?? ""),
      userName: String(d.userName ?? "Utilisateur"),
      userProxyjobId: typeof d.userProxyjobId === "string" ? d.userProxyjobId : null,
      kind,
      rating,
      title: String(d.title ?? ""),
      message: String(d.message ?? ""),
      page: typeof d.page === "string" ? d.page : null,
      deviceInfo: typeof d.deviceInfo === "string" ? d.deviceInfo : null,
      status,
      internalNote: typeof d.internalNote === "string" ? d.internalNote : "",
      createdAt: String(d.createdAt ?? ""),
      updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : null,
    });
  }

  items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return {
    stats: {
      total: snap.size,
      nouveaux: nouveauxCount,
      bugs: bugsCount,
      recommandations: recosCount,
      avis: avisCount,
      avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
    },
    items: items.slice(0, limitCount),
  };
}

export async function updateAdminFeedback(
  actor: VerifiedAdminContext,
  input: {
    feedbackId: string;
    status: string;
    internalNote?: string;
    reason: string;
    ipAddress?: string | null;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "reports.resolve");
  const feedbackId = sanitizeUserText(input.feedbackId, 120);
  if (!feedbackId || !/^[a-zA-Z0-9_-]{3,120}$/.test(feedbackId)) {
    throw new AdminSecurityError("INVALID_INPUT", "Identifiant de retour invalide.", 400);
  }
  if (!VALID_FEEDBACK_STATUSES.has(input.status)) {
    throw new AdminSecurityError("INVALID_INPUT", "Statut de traitement invalide.", 400);
  }
  const cleanReason = validateAdminActionReason(input.reason);
  const cleanNote =
    input.internalNote !== undefined ? sanitizeUserText(input.internalNote, 1000) : undefined;

  const ref = deps.db.collection("appFeedback").doc(feedbackId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Avis ou signalement introuvable.", 404);
  }
  const prev = snap.data() as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  const patch: Record<string, unknown> = {
    status: input.status,
    updatedAt: nowIso,
    updatedBy: actor.uid,
  };
  if (cleanNote !== undefined) patch.internalNote = cleanNote;

  await ref.update(patch);

  await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "feedback.update",
      targetType: "feedback",
      targetId: feedbackId,
      previousValue: { status: prev.status ?? "nouveau" },
      newValue: { status: input.status, hasNote: Boolean(cleanNote) },
      reason: cleanReason,
      outcome: "allowed",
      ipAddress: input.ipAddress ?? null,
    },
    deps
  );

  return { ok: true, id: feedbackId, status: input.status, updatedAt: nowIso };
}

// ---------------------------------------------------------------------------
// CENTRE DE NOTIFICATIONS & ALERTES ADMIN
// ---------------------------------------------------------------------------

export async function getAdminNotifications(
  actor: VerifiedAdminContext,
  options: { category?: string; limit?: number; nowMs?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "dashboard.read");
  const nowMs = options.nowMs ?? Date.now();
  const dayAgoMs = nowMs - 86_400_000;
  const weekAgoMs = nowMs - 7 * 86_400_000;
  const monthAgoMs = nowMs - 30 * 86_400_000;
  const limitCount = Math.min(Math.max(Number(options.limit) || 60, 1), 150);

  const canReadReports = hasAdminPermission(actor.role, "reports.read");
  const canReadAudit = hasAdminPermission(actor.role, "audit.read");
  const canReadOffers = hasAdminPermission(actor.role, "offers.read");
  const canReadUsers = hasAdminPermission(actor.role, "users.read");

  const [regSnap, usersSnap, reportsSnap, feedbackSnap, offersSnap, auditSnap] = await Promise.all([
    deps.db.collection("adminRegistry").doc(actor.uid).get(),
    canReadUsers ? deps.db.collection("users").limit(1000).get() : Promise.resolve(null),
    canReadReports ? deps.db.collection("reports").limit(300).get() : Promise.resolve(null),
    canReadReports ? deps.db.collection("appFeedback").limit(300).get() : Promise.resolve(null),
    canReadOffers ? deps.db.collection("offers").limit(300).get() : Promise.resolve(null),
    canReadAudit ? deps.db.collection("adminAuditLogs").limit(150).get() : Promise.resolve(null),
  ]);

  const lastNotifReadAt =
    regSnap.exists && typeof (regSnap.data() as Record<string, unknown>)?.lastNotifReadAt === "string"
      ? String((regSnap.data() as Record<string, unknown>).lastNotifReadAt)
      : null;
  const lastReadMs = parseDateMs(lastNotifReadAt) ?? 0;

  let signups24h = 0;
  let signups7d = 0;
  let signups30d = 0;
  let pendingReports = 0;
  let pendingFeedback = 0;
  let newBugs = 0;
  let openOffers = 0;
  let disputedOffers = 0;

  const items: Array<{
    id: string;
    category: "users" | "reports" | "feedback" | "offers" | "audit";
    severity: "info" | "warning" | "critical";
    title: string;
    detail: string;
    createdAt: string;
    unread: boolean;
    targetTab: "users" | "reports" | "feedback" | "offers" | "audit";
  }> = [];

  if (usersSnap) {
    const recentUsers: Array<{ id: string; name: string; pj: string; createdAt: string; ms: number }> = [];
    for (const doc of usersSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const ms = parseDateMs(d.createdAt);
      if (ms === null) continue;
      if (ms >= dayAgoMs) signups24h++;
      if (ms >= weekAgoMs) signups7d++;
      if (ms >= monthAgoMs) signups30d++;
      recentUsers.push({
        id: doc.id,
        name: String(d.name ?? "Nouveau membre"),
        pj: typeof d.proxyjob_id === "string" ? d.proxyjob_id : "",
        createdAt: String(d.createdAt ?? ""),
        ms,
      });
    }
    recentUsers.sort((a, b) => b.ms - a.ms);
    for (const u of recentUsers.slice(0, 15)) {
      items.push({
        id: `user_${u.id}`,
        category: "users",
        severity: "info",
        title: `Nouvel inscrit : ${u.name}`,
        detail: u.pj ? `Identifiant ${u.pj}` : "Compte créé sur ProxyJob",
        createdAt: u.createdAt,
        unread: u.ms > lastReadMs,
        targetTab: "users",
      });
    }
  }

  if (reportsSnap) {
    for (const doc of reportsSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const st = String(d.status ?? "nouveau");
      if (st === "open" || st === "new" || st === "nouveau" || st === "en_examen" || st === "en_attente") {
        pendingReports++;
      }
      const ms = parseDateMs(d.createdAt) ?? 0;
      const reason = String(d.reason ?? "Signalement utilisateur").slice(0, 140);
      items.push({
        id: `report_${doc.id}`,
        category: "reports",
        severity: "critical",
        title: `Signalement (${st})`,
        detail: reason,
        createdAt: String(d.createdAt ?? ""),
        unread: ms > lastReadMs,
        targetTab: "reports",
      });
    }
  }

  if (feedbackSnap) {
    for (const doc of feedbackSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const kind = String(d.kind ?? "avis");
      const st = String(d.status ?? "nouveau");
      if (st === "nouveau" || st === "en_examen") {
        pendingFeedback++;
        if (kind === "bug") newBugs++;
      }
      const ms = parseDateMs(d.createdAt) ?? 0;
      const title = String(d.title ?? "Retour utilisateur");
      const userName = String(d.userName ?? "Membre");
      items.push({
        id: `fb_${doc.id}`,
        category: "feedback",
        severity: kind === "bug" ? "warning" : "info",
        title:
          kind === "bug"
            ? `Bug signalé : ${title}`
            : kind === "recommandation"
              ? `Recommandation : ${title}`
              : `Nouvel avis (${d.rating ?? "?"}/5) : ${title}`,
        detail: `Par ${userName}`,
        createdAt: String(d.createdAt ?? ""),
        unread: ms > lastReadMs,
        targetTab: "feedback",
      });
    }
  }

  if (offersSnap) {
    for (const doc of offersSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const st = String(d.status ?? "open");
      if (st === "open") openOffers++;
      if (st === "disputed") disputedOffers++;
      if (st === "disputed" || st === "pending_validation" || st === "open") {
        const ms = parseDateMs(d.createdAt) ?? 0;
        items.push({
          id: `offer_${doc.id}`,
          category: "offers",
          severity: st === "disputed" ? "critical" : "info",
          title:
            st === "disputed"
              ? `Litige sur mission : ${String(d.title ?? "Mission")}`
              : st === "pending_validation"
                ? `En attente validation : ${String(d.title ?? "Mission")}`
                : `Nouvelle mission : ${String(d.title ?? "Mission")}`,
          detail: `${String(d.category ?? "Service")} · ${String(d.city ?? "Zone non précisée")}`,
          createdAt: String(d.createdAt ?? ""),
          unread: ms > lastReadMs,
          targetTab: "offers",
        });
      }
    }
  }

  if (auditSnap) {
    const CRITICAL_ACTIONS = new Set([
      "users.suspend",
      "users.ban",
      "users.delete_permanent",
      "admin.role_assign",
      "admin.emergency_lockdown",
      "config.update_critical",
    ]);
    for (const doc of auditSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const act = String(d.action ?? "");
      if (!CRITICAL_ACTIONS.has(act)) continue;
      const iso = String(d.occurredAtIso ?? "");
      const ms = parseDateMs(iso) ?? 0;
      items.push({
        id: `audit_${doc.id}`,
        category: "audit",
        severity: "warning",
        title: `Action sensible : ${act}`,
        detail: String(d.reason ?? "Action enregistrée dans le journal d'audit").slice(0, 140),
        createdAt: iso,
        unread: ms > lastReadMs,
        targetTab: "audit",
      });
    }
  }

  items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
  const unreadCount = items.filter((i) => i.unread).length;
  const catFilter = options.category?.trim();
  const filtered = catFilter ? items.filter((i) => i.category === catFilter) : items;

  return {
    unreadCount,
    lastNotifReadAt,
    summary: {
      signups24h,
      signups7d,
      signups30d,
      pendingReports,
      pendingFeedback,
      newBugs,
      openOffers,
      disputedOffers,
    },
    items: filtered.slice(0, limitCount),
  };
}

export async function markAdminNotificationsRead(
  actor: VerifiedAdminContext,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  assertPerm(actor, "dashboard.read");
  const nowIso = new Date().toISOString();
  await deps.db.collection("adminRegistry").doc(actor.uid).set(
    { lastNotifReadAt: nowIso },
    { merge: true }
  );
  return { ok: true, lastNotifReadAt: nowIso };
}
