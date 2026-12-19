import {
  getDefaultAdminServerDeps,
  writeAdminAuditLog,
  type AdminServerDeps,
} from "./admin-audit.server";
import type { VerifiedAdminContext } from "./admin-auth.server";
import {
  ADMIN_REAUTH_MAX_AGE_SEC,
  AdminSecurityError,
  hasAdminPermission,
  validateAdminActionReason,
} from "./admin-security";
import { sanitizeText } from "./validation";

if (typeof window !== "undefined") {
  throw new Error("admin-finance-config.server ne doit jamais être importé côté navigateur.");
}

export const CREDIT_WALLETS_COLLECTION = "creditWallets";
export const FINANCIAL_TRANSACTIONS_COLLECTION = "financialTransactions";
export const BOOST_ORDERS_COLLECTION = "boostOrders";
export const PAYOUT_REQUESTS_COLLECTION = "payoutRequests";
export const APP_CONFIG_COLLECTION = "appConfig";
export const APP_CONFIG_PRIVATE_COLLECTION = "appConfigPrivate";
export const APP_CONFIG_HISTORY_COLLECTION = "appConfigHistory";

export type FinancialOperationType =
  | "credit_grant"
  | "credit_debit"
  | "credit_purchase"
  | "boost_payment"
  | "refund_credit"
  | "payout_settle"
  | "payout_reject";

export const ALLOWED_FINANCIAL_OPERATIONS = new Set<FinancialOperationType>([
  "credit_grant",
  "credit_debit",
  "credit_purchase",
  "boost_payment",
  "refund_credit",
  "payout_settle",
  "payout_reject",
]);

const REFUNDABLE_TX_TYPES = new Set([
  "credit_purchase",
  "credit_debit",
  "boost_payment",
  "publication_fee",
]);

const ALLOWED_CURRENCIES = new Set(["XOF", "EUR", "USD"]);

// ---------------------------------------------------------------------------
// MODULE 5 : GESTION FINANCIÈRE ATOMIQUE & NON-RÉTROACTIVE
// ---------------------------------------------------------------------------

export async function getAdminFinanceOverview(
  actor: VerifiedAdminContext,
  options: { targetUid?: string; limit?: number } = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  if (!hasAdminPermission(actor.role, "finance.read")) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Permission finance.read requise pour consulter les données financières.",
      403
    );
  }

  const limitCount = Math.min(Math.max(Number(options.limit) || 100, 1), 250);
  const filterUid = options.targetUid?.trim() || "";
  const [walletsSnap, txSnap, boostsSnap, payoutsSnap] = await Promise.all([
    deps.db.collection(CREDIT_WALLETS_COLLECTION).limit(500).get(),
    deps.db.collection(FINANCIAL_TRANSACTIONS_COLLECTION).limit(500).get(),
    deps.db.collection(BOOST_ORDERS_COLLECTION).limit(500).get(),
    deps.db.collection(PAYOUT_REQUESTS_COLLECTION).limit(500).get(),
  ]);

  let totalAvailableCredits = 0;
  let totalSpentCredits = 0;
  const wallets = [];
  for (const doc of walletsSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    if (filterUid && doc.id !== filterUid) continue;
    const balance = typeof d.balance === "number" ? d.balance : 0;
    const lifetimeSpent = typeof d.lifetimeSpent === "number" ? d.lifetimeSpent : 0;
    totalAvailableCredits += balance;
    totalSpentCredits += lifetimeSpent;
    wallets.push({
      uid: doc.id,
      balance,
      lifetimePurchased: typeof d.lifetimePurchased === "number" ? d.lifetimePurchased : 0,
      lifetimeSpent,
      updatedAtIso: typeof d.updatedAtIso === "string" ? d.updatedAtIso : "",
    });
  }

  const revenueByCurrency: Record<string, number> = { XOF: 0, EUR: 0, USD: 0 };
  let totalRefundedCredits = 0;
  const transactions = [];
  for (const doc of txSnap.docs) {
    const d = doc.data() as Record<string, unknown>;
    if (filterUid && d.userId !== filterUid) continue;
    const type = String(d.type ?? "");
    const status = String(d.status ?? "settled");
    const cur = typeof d.currency === "string" && ALLOWED_CURRENCIES.has(d.currency) ? d.currency : "XOF";
    const amt = typeof d.monetaryAmount === "number" ? d.monetaryAmount : 0;
    const credits = typeof d.creditsDelta === "number" ? d.creditsDelta : 0;
    if (
      status === "settled" &&
      (type === "credit_purchase" || type === "boost_payment" || type === "publication_fee")
    ) {
      revenueByCurrency[cur] += amt;
    }
    if (type === "refund_credit" && credits > 0) totalRefundedCredits += credits;

    transactions.push({
      id: doc.id,
      userId: String(d.userId ?? ""),
      type,
      status,
      creditsDelta: credits,
      monetaryAmount: amt,
      currency: cur,
      reason: String(d.reason ?? ""),
      referenceTxId: typeof d.referenceTxId === "string" ? d.referenceTxId : null,
      refundedCredits: typeof d.refundedCredits === "number" ? d.refundedCredits : 0,
      createdBy: String(d.createdBy ?? ""),
      createdAtIso: typeof d.createdAtIso === "string" ? d.createdAtIso : "",
    });
  }
  transactions.sort((a, b) => (b.createdAtIso > a.createdAtIso ? 1 : -1));

  const boostOrders = boostsSnap.docs
    .map((d): Record<string, unknown> & { id: string } => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
    .filter((b) => !filterUid || b.userId === filterUid);
  const payoutRequests = payoutsSnap.docs
    .map((d): Record<string, unknown> & { id: string } => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
    .filter((p) => !filterUid || p.userId === filterUid);

  return {
    summary: {
      walletsCount: wallets.length,
      totalAvailableCredits,
      totalSpentCredits,
      totalRefundedCredits,
      revenueByCurrency,
      boostOrdersCount: boostOrders.length,
      payoutRequestsCount: payoutRequests.length,
    },
    wallets: wallets.slice(0, limitCount),
    transactions: transactions.slice(0, limitCount),
    boostOrders: boostOrders.slice(0, limitCount),
    payoutRequests: payoutRequests.slice(0, limitCount),
  };
}

export async function executeFinancialOperationSecure(
  actor: VerifiedAdminContext,
  params: {
    targetUid: string;
    operationType: FinancialOperationType;
    creditsDelta?: number;
    monetaryAmount?: number;
    currency?: string;
    reason: string;
    referenceTxId?: string;
    payoutId?: string;
    ipAddress?: string | null;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  if (!hasAdminPermission(actor.role, "finance.write")) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Permission finance.write requise pour exécuter une opération financière.",
      403
    );
  }

  const rawOp = typeof params.operationType === "string" ? params.operationType.trim() : "";
  if (!ALLOWED_FINANCIAL_OPERATIONS.has(rawOp as FinancialOperationType)) {
    throw new AdminSecurityError(
      "INVALID_INPUT",
      "Type d'opération financière inconnu ou non autorisé.",
      400
    );
  }
  const operationType = rawOp as FinancialOperationType;

  const targetUid = params.targetUid.trim();
  if (!targetUid) throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant utilisateur manquant.", 400);
  const reason = validateAdminActionReason(params.reason);
  const currency = typeof params.currency === "string" ? params.currency.trim().toUpperCase() : "XOF";
  if (!ALLOWED_CURRENCIES.has(currency)) {
    throw new AdminSecurityError("INVALID_INPUT", "Devise non supportée (XOF, EUR, USD uniquement).", 400);
  }

  const creditsRaw = params.creditsDelta ?? 0;
  const monetaryRaw = params.monetaryAmount ?? 0;
  if (!Number.isFinite(creditsRaw) || !Number.isInteger(creditsRaw) || creditsRaw < 0 || creditsRaw > 10_000_000) {
    throw new AdminSecurityError("INVALID_AMOUNT", "Le nombre de crédits doit être un entier positif valide.", 400);
  }
  if (!Number.isFinite(monetaryRaw) || monetaryRaw < 0 || monetaryRaw > 1_000_000_000) {
    throw new AdminSecurityError("INVALID_AMOUNT", "Le montant monétaire doit être un nombre positif valide.", 400);
  }

  if (
    (operationType === "credit_grant" ||
      operationType === "credit_debit" ||
      operationType === "credit_purchase" ||
      operationType === "boost_payment" ||
      operationType === "refund_credit") &&
    creditsRaw <= 0
  ) {
    throw new AdminSecurityError("INVALID_AMOUNT", "Un montant de crédits strictement positif est requis.", 400);
  }

  if (operationType === "refund_credit" && !params.referenceTxId?.trim()) {
    throw new AdminSecurityError(
      "INVALID_INPUT",
      "L'identifiant de transaction d'origine (referenceTxId) est obligatoire pour un remboursement.",
      400
    );
  }

  if (
    (operationType === "payout_settle" || operationType === "payout_reject") &&
    !params.payoutId?.trim()
  ) {
    throw new AdminSecurityError(
      "INVALID_INPUT",
      "L'identifiant de demande de retrait (payoutId) est obligatoire.",
      400
    );
  }

  const userSnap = await deps.db.collection("users").doc(targetUid).get();
  if (!userSnap.exists) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Utilisateur cible introuvable.", 404);
  }
  const uData = userSnap.data() as Record<string, unknown>;
  if (uData.deletedPermanent === true || uData.banned === true) {
    throw new AdminSecurityError(
      "INVALID_INPUT",
      "Opération financière impossible sur un compte banni ou supprimé définitivement.",
      409
    );
  }

  const nowIso = new Date().toISOString();
  const signedCreditsDelta =
    operationType === "credit_debit" || operationType === "boost_payment"
      ? -creditsRaw
      : operationType === "payout_settle" || operationType === "payout_reject"
        ? 0
        : creditsRaw;

  const txId = deps.db.collection(FINANCIAL_TRANSACTIONS_COLLECTION).doc().id;
  const walletRef = deps.db.collection(CREDIT_WALLETS_COLLECTION).doc(targetUid);
  const txRef = deps.db.collection(FINANCIAL_TRANSACTIONS_COLLECTION).doc(txId);

  const txResult = await deps.db.runTransaction(async (tx) => {
    const walletSnap = await tx.get(walletRef);
    const prevWallet = walletSnap.exists
      ? (walletSnap.data() as Record<string, unknown>)
      : { userId: targetUid, balance: 0, lifetimePurchased: 0, lifetimeSpent: 0 };

    const prevBalance = typeof prevWallet.balance === "number" ? prevWallet.balance : 0;
    const prevPurchased = typeof prevWallet.lifetimePurchased === "number" ? prevWallet.lifetimePurchased : 0;
    const prevSpent = typeof prevWallet.lifetimeSpent === "number" ? prevWallet.lifetimeSpent : 0;
    const nextBalance = prevBalance + signedCreditsDelta;

    if (nextBalance < 0) {
      throw new AdminSecurityError(
        "INSUFFICIENT_BALANCE",
        "Solde de crédits insuffisant pour effectuer ce débit.",
        409
      );
    }

    if (params.referenceTxId?.trim()) {
      const refDocRef = deps.db
        .collection(FINANCIAL_TRANSACTIONS_COLLECTION)
        .doc(params.referenceTxId.trim());
      const refSnap = await tx.get(refDocRef);
      if (!refSnap.exists) {
        throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Transaction de référence introuvable.", 404);
      }
      const refData = refSnap.data() as Record<string, unknown>;
      if (refData?.userId !== targetUid) {
        throw new AdminSecurityError(
          "INVALID_INPUT",
          "La transaction de référence n'appartient pas à cet utilisateur.",
          400
        );
      }
      if (operationType === "refund_credit") {
        const refType = String(refData.type ?? "");
        if (!REFUNDABLE_TX_TYPES.has(refType)) {
          throw new AdminSecurityError(
            "INVALID_INPUT",
            "Seuls les achats de crédits, boosts ou débits peuvent faire l'objet d'un remboursement.",
            400
          );
        }
        const origCredits = Math.abs(
          typeof refData.creditsDelta === "number" ? refData.creditsDelta : 0
        );
        const alreadyRefunded =
          typeof refData.refundedCredits === "number" ? refData.refundedCredits : 0;
        if (origCredits <= 0 || alreadyRefunded + creditsRaw > origCredits) {
          throw new AdminSecurityError(
            "INVALID_AMOUNT",
            `Remboursement refusé : plafond disponible ${Math.max(0, origCredits - alreadyRefunded)} crédit(s).`,
            409
          );
        }
        tx.set(refDocRef, {
          ...refData,
          refundedCredits: alreadyRefunded + creditsRaw,
          lastRefundAtIso: nowIso,
        });
      }
    }

    if (params.payoutId?.trim()) {
      const payoutRef = deps.db.collection(PAYOUT_REQUESTS_COLLECTION).doc(params.payoutId.trim());
      const payoutSnap = await tx.get(payoutRef);
      if (!payoutSnap.exists) {
        throw new AdminSecurityError("RESOURCE_NOT_FOUND", "Demande de retrait introuvable.", 404);
      }
      const pData = payoutSnap.data() as Record<string, unknown>;
      if (pData.userId !== targetUid) {
        throw new AdminSecurityError(
          "INVALID_INPUT",
          "Cette demande de retrait n'appartient pas à l'utilisateur ciblé.",
          400
        );
      }
      if (pData.status !== "pending") {
        throw new AdminSecurityError("INVALID_INPUT", "Cette demande de retrait a déjà été traitée.", 409);
      }
      tx.set(payoutRef, {
        ...pData,
        status: operationType === "payout_settle" ? "settled" : "rejected",
        processedBy: actor.uid,
        processedReason: reason,
        processedAtIso: nowIso,
      });
    }

    const nextPurchased =
      operationType === "credit_purchase" ? prevPurchased + creditsRaw : prevPurchased;
    const nextSpent =
      signedCreditsDelta < 0 ? prevSpent + Math.abs(signedCreditsDelta) : prevSpent;

    tx.set(walletRef, {
      userId: targetUid,
      balance: nextBalance,
      lifetimePurchased: nextPurchased,
      lifetimeSpent: nextSpent,
      updatedAtIso: nowIso,
      updatedBy: actor.uid,
    });

    // Ledger append-only : jamais de modification rétroactive des montants passés
    tx.set(txRef, {
      id: txId,
      userId: targetUid,
      type: operationType,
      status: "settled",
      creditsDelta: signedCreditsDelta,
      previousBalance: prevBalance,
      newBalance: nextBalance,
      monetaryAmount: monetaryRaw,
      currency,
      reason,
      referenceTxId: params.referenceTxId?.trim() || null,
      payoutId: params.payoutId?.trim() || null,
      createdBy: actor.uid,
      createdAtIso: nowIso,
      createdAt: deps.getServerTimestamp(),
    });

    if (operationType === "boost_payment") {
      const boostRef = deps.db.collection(BOOST_ORDERS_COLLECTION).doc();
      tx.set(boostRef, {
        id: boostRef.id,
        userId: targetUid,
        transactionId: txId,
        creditsSpent: creditsRaw,
        monetaryAmount: monetaryRaw,
        currency,
        status: "active",
        createdBy: actor.uid,
        createdAtIso: nowIso,
      });
    }

    return { prevBalance, nextBalance };
  });

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "finance.adjustment",
      targetType: "financial_wallet",
      targetId: targetUid,
      previousValue: { balance: txResult.prevBalance },
      newValue: {
        balance: txResult.nextBalance,
        operationType,
        creditsDelta: signedCreditsDelta,
        monetaryAmount: monetaryRaw,
        currency,
        transactionId: txId,
      },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return {
    ok: true,
    transactionId: txId,
    targetUid,
    previousBalance: txResult.prevBalance,
    newBalance: txResult.nextBalance,
    auditLogId,
  };
}

// ---------------------------------------------------------------------------
// MODULE 6 : CONFIGURATION PLATEFORME & HISTORISATION TARIFAIRE
// ---------------------------------------------------------------------------

const CRITICAL_CONFIG_KEYS = new Set([
  "tariffs",
  "creditPacks",
  "boostFormulas",
  "maintenanceMode",
  "feePercent",
]);

function normalizeStringList(raw: unknown, fieldName: string, maxItems = 60, maxItemLen = 60): string[] {
  if (!Array.isArray(raw)) {
    throw new AdminSecurityError("INVALID_INPUT", `${fieldName} doit être une liste.`, 400);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      throw new AdminSecurityError("INVALID_INPUT", `Élément invalide dans ${fieldName}.`, 400);
    }
    const clean = sanitizeText(item, maxItemLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function validateAndSanitizeConfigEntry(
  key: string,
  val: unknown,
  prevValue: unknown
): unknown {
  switch (key) {
    case "maintenanceMode":
      if (typeof val !== "boolean") {
        throw new AdminSecurityError("INVALID_INPUT", "maintenanceMode doit être un booléen.", 400);
      }
      return val;
    case "announcement":
      if (typeof val !== "string") {
        throw new AdminSecurityError("INVALID_INPUT", "announcement doit être une chaîne de texte.", 400);
      }
      return sanitizeText(val, 400);
    case "categories":
    case "subCategories":
    case "serviceZones":
      return normalizeStringList(val, key);
    case "tariffs": {
      if (!val || typeof val !== "object" || Array.isArray(val)) {
        throw new AdminSecurityError("INVALID_INPUT", "tariffs doit être un objet structuré.", 400);
      }
      const prevObj =
        prevValue && typeof prevValue === "object" && !Array.isArray(prevValue)
          ? (prevValue as Record<string, unknown>)
          : {};
      const nextObj: Record<string, number> = {};
      for (const [k, v] of Object.entries(prevObj)) {
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) nextObj[k] = v;
      }
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        const num = Number(v);
        if (!Number.isFinite(num) || num < 0 || num > 100_000_000) {
          throw new AdminSecurityError("INVALID_INPUT", `Tarif invalide pour ${k}.`, 400);
        }
        nextObj[sanitizeText(k, 40)] = Math.round(num);
      }
      return nextObj;
    }
    case "feePercent": {
      const fee = Number(val);
      if (!Number.isFinite(fee) || fee < 0 || fee > 50) {
        throw new AdminSecurityError("INVALID_INPUT", "feePercent doit être compris entre 0 et 50.", 400);
      }
      return Number(fee.toFixed(2));
    }
    case "payoutMinAmount": {
      const minAmt = Number(val);
      if (!Number.isFinite(minAmt) || !Number.isInteger(minAmt) || minAmt < 0 || minAmt > 50_000_000) {
        throw new AdminSecurityError("INVALID_INPUT", "payoutMinAmount invalide.", 400);
      }
      return minAmt;
    }
    case "creditPacks":
    case "boostFormulas":
      if (!Array.isArray(val) || val.length > 30) {
        throw new AdminSecurityError("INVALID_INPUT", `${key} doit être une liste (max 30).`, 400);
      }
      return val;
    case "publicationSettings":
    case "institutionalPages":
    case "supportSettings":
    case "antiSpamThresholds":
      if (!val || typeof val !== "object" || Array.isArray(val)) {
        throw new AdminSecurityError("INVALID_INPUT", `${key} doit être un objet JSON.`, 400);
      }
      return val;
    default:
      throw new AdminSecurityError("INVALID_INPUT", `Clé de configuration non reconnue : ${key}`, 400);
  }
}

export async function getAdminAppConfig(
  actor: VerifiedAdminContext,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  if (!hasAdminPermission(actor.role, "config.read")) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Permission config.read requise pour lire la configuration.",
      403
    );
  }

  const [publicSnap, privateSnap, histSnap] = await Promise.all([
    deps.db.collection(APP_CONFIG_COLLECTION).doc("public").get(),
    deps.db.collection(APP_CONFIG_PRIVATE_COLLECTION).doc("settings").get(),
    deps.db.collection(APP_CONFIG_HISTORY_COLLECTION).limit(100).get(),
  ]);

  const history = histSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) =>
      String((b as Record<string, unknown>).changedAtIso ?? "") >
      String((a as Record<string, unknown>).changedAtIso ?? "")
        ? 1
        : -1
    );

  return {
    publicConfig: publicSnap.exists ? publicSnap.data() : {},
    privateConfig: privateSnap.exists ? privateSnap.data() : {},
    history: history.slice(0, 50),
  };
}

export async function updateAppConfigSecure(
  actor: VerifiedAdminContext,
  params: {
    updates: Record<string, unknown>;
    reason: string;
    confirmCritical?: string;
    ipAddress?: string | null;
    nowSec?: number;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
) {
  if (!hasAdminPermission(actor.role, "config.write")) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Permission config.write requise pour modifier la configuration.",
      403
    );
  }

  const updates = params.updates;
  if (!updates || typeof updates !== "object" || Array.isArray(updates) || Object.keys(updates).length === 0) {
    throw new AdminSecurityError("INVALID_INPUT", "Objet de configuration vide ou invalide.", 400);
  }

  const keys = Object.keys(updates);
  const touchesCritical = keys.some((k) => CRITICAL_CONFIG_KEYS.has(k));
  if (touchesCritical) {
    if (!hasAdminPermission(actor.role, "config.write_critical")) {
      await writeAdminAuditLog(
        {
          adminUid: actor.uid,
          adminEmail: actor.email,
          adminProxyjobId: actor.proxyjobId,
          adminRole: actor.role,
          action: "admin.access_denied",
          targetType: "app_config",
          targetId: "public",
          reason: `Tentative de modification critique (${keys.join(",")}) sans permission config.write_critical`,
          outcome: "denied",
          ipAddress: params.ipAddress ?? null,
          errorCode: "INSUFFICIENT_PERMISSION",
        },
        deps
      ).catch(() => undefined);
      throw new AdminSecurityError(
        "INSUFFICIENT_PERMISSION",
        "Seul un Super Administrateur peut modifier les tarifs, formules de boost ou le mode maintenance.",
        403
      );
    }
    const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
    if (nowSec - actor.authTimeSec > ADMIN_REAUTH_MAX_AGE_SEC) {
      throw new AdminSecurityError(
        "REAUTH_REQUIRED",
        "La modification d'un paramètre critique exige une réauthentification récente (< 5 minutes).",
        401
      );
    }
    if (params.confirmCritical !== "CONFIRM_CRITICAL_CONFIG") {
      throw new AdminSecurityError(
        "CONFIRMATION_REQUIRED",
        "Confirmation explicite requise (CONFIRM_CRITICAL_CONFIG) pour modifier un paramètre critique.",
        400
      );
    }
  }

  const reason = validateAdminActionReason(params.reason);
  const publicRef = deps.db.collection(APP_CONFIG_COLLECTION).doc("public");
  const privateRef = deps.db.collection(APP_CONFIG_PRIVATE_COLLECTION).doc("settings");
  const historyRef = deps.db.collection(APP_CONFIG_HISTORY_COLLECTION).doc();

  const PUBLIC_KEYS = new Set([
    "categories",
    "subCategories",
    "serviceZones",
    "tariffs",
    "creditPacks",
    "boostFormulas",
    "publicationSettings",
    "announcement",
    "institutionalPages",
    "supportSettings",
    "maintenanceMode",
  ]);
  const PRIVATE_KEYS = new Set(["feePercent", "antiSpamThresholds", "payoutMinAmount"]);

  const applyConfigMutation = async (
    readPair: () => Promise<[Record<string, unknown>, Record<string, unknown>]>,
    writeAll: (
      pub: Record<string, unknown>,
      priv: Record<string, unknown>,
      hist: Record<string, unknown>
    ) => void | Promise<void>
  ) => {
    const [prevPublic, prevPrivate] = await readPair();
    const nextPublic = { ...prevPublic };
    const nextPrivate = { ...prevPrivate };
    const previousSnapshot: Record<string, unknown> = {};
    const newSnapshot: Record<string, unknown> = {};

    for (const [key, val] of Object.entries(updates)) {
      if (PUBLIC_KEYS.has(key)) {
        const sanitizedVal = validateAndSanitizeConfigEntry(key, val, prevPublic[key]);
        previousSnapshot[key] = prevPublic[key] ?? null;
        nextPublic[key] = sanitizedVal;
        newSnapshot[key] = sanitizedVal;
      } else if (PRIVATE_KEYS.has(key)) {
        const sanitizedVal = validateAndSanitizeConfigEntry(key, val, prevPrivate[key]);
        previousSnapshot[key] = prevPrivate[key] ?? null;
        nextPrivate[key] = sanitizedVal;
        newSnapshot[key] = sanitizedVal;
      } else {
        throw new AdminSecurityError("INVALID_INPUT", `Clé de configuration non reconnue : ${key}`, 400);
      }
    }

    const nextVersion = (typeof prevPublic.version === "number" ? prevPublic.version : 0) + 1;
    const nowIso = new Date().toISOString();
    nextPublic.version = nextVersion;
    nextPublic.updatedAtIso = nowIso;
    nextPrivate.version = nextVersion;
    nextPrivate.updatedAtIso = nowIso;
    nextPrivate.updatedBy = actor.uid;

    await writeAll(nextPublic, nextPrivate, {
      id: historyRef.id,
      version: nextVersion,
      changedKeys: keys,
      previousValue: previousSnapshot,
      newValue: newSnapshot,
      critical: touchesCritical,
      reason,
      changedBy: actor.uid,
      changedAtIso: nowIso,
      createdAt: deps.getServerTimestamp(),
    });

    return { nextVersion, previousSnapshot, newSnapshot };
  };

  const result =
    typeof deps.db.runTransaction === "function"
      ? await deps.db.runTransaction(async (tx) =>
          applyConfigMutation(
            async () => {
              const [pSnap, prSnap] = await Promise.all([tx.get(publicRef), tx.get(privateRef)]);
              return [
                pSnap.exists ? (pSnap.data() as Record<string, unknown>) : { version: 0 },
                prSnap.exists ? (prSnap.data() as Record<string, unknown>) : { version: 0 },
              ];
            },
            (pub, priv, hist) => {
              tx.set(publicRef, pub);
              tx.set(privateRef, priv);
              tx.set(historyRef, hist);
            }
          )
        )
      : await applyConfigMutation(
          async () => {
            const [pSnap, prSnap] = await Promise.all([publicRef.get(), privateRef.get()]);
            return [
              pSnap.exists ? (pSnap.data() as Record<string, unknown>) : { version: 0 },
              prSnap.exists ? (prSnap.data() as Record<string, unknown>) : { version: 0 },
            ];
          },
          async (pub, priv, hist) => {
            await Promise.all([publicRef.set(pub), privateRef.set(priv), historyRef.set(hist)]);
          }
        );

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: touchesCritical ? "config.update_critical" : "config.update",
      targetType: "app_config",
      targetId: `v${result.nextVersion}`,
      previousValue: result.previousSnapshot,
      newValue: result.newSnapshot,
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return { ok: true, version: result.nextVersion, historyId: historyRef.id, auditLogId };
}
