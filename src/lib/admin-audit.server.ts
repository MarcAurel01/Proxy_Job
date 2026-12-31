import { createHash, createHmac } from "node:crypto";
import type { Auth } from "firebase-admin/auth";
import type { AppCheck } from "firebase-admin/app-check";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { adminAppCheck, adminAuth, adminDb } from "./firebase-admin";
import {
  serializeCanonicalAuditPayload,
  type AdminAuditAction,
  type AdminAuditOutcome,
  type AdminRole,
} from "./admin-security";

if (typeof window !== "undefined") {
  throw new Error("admin-audit.server ne doit jamais être importé côté navigateur.");
}

export const ADMIN_REGISTRY_COLLECTION = "adminRegistry";
export const ADMIN_AUDIT_LOGS_COLLECTION = "adminAuditLogs";

export interface AdminAuditWriteInput {
  adminUid: string;
  adminEmail: string | null;
  adminProxyjobId: string | null;
  adminRole: AdminRole | "unassigned";
  action: AdminAuditAction;
  targetType:
    | "admin_account"
    | "user_account"
    | "admin_session"
    | "report"
    | "feedback"
    | "offer"
    | "financial_wallet"
    | "app_config"
    | "system";
  targetId: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  reason: string;
  outcome: AdminAuditOutcome;
  ipAddress?: string | null;
  errorCode?: string | null;
}

export interface AdminServerDeps {
  auth: Pick<Auth, "verifyIdToken" | "getUser" | "setCustomUserClaims" | "revokeRefreshTokens"> &
    Partial<Pick<Auth, "updateUser">>;
  appCheck: Pick<AppCheck, "verifyToken">;
  db: Firestore;
  getServerTimestamp: () => unknown;
  mfaMasterKey?: Buffer;
}

export function getDefaultAdminServerDeps(): AdminServerDeps {
  return {
    auth: adminAuth,
    appCheck: adminAppCheck,
    db: adminDb,
    getServerTimestamp: () => FieldValue.serverTimestamp(),
  };
}

/**
 * Calcule une empreinte d'intégrité HMAC-SHA256 sur le payload canonique de l'entrée d'audit.
 * En production (hors émulateur/tests locaux explicites), exige `ADMIN_AUDIT_HMAC_KEY` >= 16 car.
 * afin d'empêcher tout repli silencieux vers un hash SHA-256 non authentifié.
 */
export function computeAuditIntegrityHash(
  payload: Record<string, unknown>,
  options: { allowLegacySha256?: boolean } = {}
): {
  algorithm: "hmac-sha256" | "sha256";
  digest: string;
} {
  const canonical = serializeCanonicalAuditPayload(payload);
  const hmacKey = process.env.ADMIN_AUDIT_HMAC_KEY?.trim();
  if (hmacKey && hmacKey.length >= 16 && !options.allowLegacySha256) {
    return {
      algorithm: "hmac-sha256",
      digest: createHmac("sha256", hmacKey).update(canonical).digest("hex"),
    };
  }
  const isProdRuntime =
    (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") &&
    !process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (!options.allowLegacySha256 && isProdRuntime) {
    throw new Error(
      "ADMIN_AUDIT_HMAC_KEY (>= 16 caractères) est obligatoire en production pour signer les journaux d'audit."
    );
  }
  return {
    algorithm: "sha256",
    digest: createHash("sha256").update(canonical).digest("hex"),
  };
}

/**
 * Écrit une entrée immuable côté serveur dans `adminAuditLogs`.
 */
export async function writeAdminAuditLog(
  input: AdminAuditWriteInput,
  deps: Pick<AdminServerDeps, "db" | "getServerTimestamp"> = getDefaultAdminServerDeps()
): Promise<string> {
  const occurredAtIso = new Date().toISOString();
  const basePayload = {
    adminUid: input.adminUid,
    adminEmail: input.adminEmail,
    adminProxyjobId: input.adminProxyjobId,
    adminRole: input.adminRole,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    previousValue: input.previousValue ?? null,
    newValue: input.newValue ?? null,
    reason: input.reason,
    outcome: input.outcome,
    ipAddress: input.ipAddress ?? null,
    errorCode: input.errorCode ?? null,
    occurredAtIso,
  };
  const { algorithm, digest } = computeAuditIntegrityHash(basePayload);
  const docRef = deps.db.collection(ADMIN_AUDIT_LOGS_COLLECTION).doc();
  await docRef.set({
    id: docRef.id,
    ...basePayload,
    integrityAlgorithm: algorithm,
    integrityHash: digest,
    createdAt: deps.getServerTimestamp(),
  });
  return docRef.id;
}
