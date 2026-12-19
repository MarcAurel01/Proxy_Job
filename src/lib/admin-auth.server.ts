import type { NextRequest } from "next/server";
import type { DecodedIdToken, UserRecord } from "firebase-admin/auth";
import {
  ADMIN_AUDIT_LOGS_COLLECTION,
  ADMIN_REGISTRY_COLLECTION,
  computeAuditIntegrityHash,
  getDefaultAdminServerDeps,
  writeAdminAuditLog,
  type AdminAuditWriteInput,
  type AdminServerDeps,
} from "./admin-audit.server";
import {
  hasActiveServerTotpEnrollment,
  revokeAllServerMfaSessionsForUid,
  verifyServerMfaSessionToken,
} from "./admin-mfa.server";
import {
  ADMIN_REAUTH_MAX_AGE_SEC,
  ADMIN_SESSION_MAX_AGE_SEC,
  AdminSecurityError,
  assertAdminIdentityRules,
  assertCanManageAdminRole,
  assertEligibleAdminTargetUser,
  extractAdminClaims,
  validateAdminActionReason,
  type AdminPermission,
  type AdminRegistryEntry,
  type AdminRegistryStatus,
  type AdminRole,
  type VerifiedAdminIdentity,
} from "./admin-security";

if (typeof window !== "undefined") {
  throw new Error("admin-auth.server ne doit jamais être importé côté navigateur.");
}

export {
  ADMIN_AUDIT_LOGS_COLLECTION,
  ADMIN_REGISTRY_COLLECTION,
  computeAuditIntegrityHash,
  getDefaultAdminServerDeps,
  writeAdminAuditLog,
  type AdminAuditWriteInput,
  type AdminServerDeps,
};

export interface VerifiedAdminContext extends VerifiedAdminIdentity {
  proxyjobId: string | null;
  registryEntry: AdminRegistryEntry;
  appCheckVerified: boolean;
  serverTotpEnrolled: boolean;
  mfaSessionId: string | null;
}

export interface VerifyAdminRequestOptions {
  permission?: AdminPermission;
  requireRecentAuth?: boolean;
  requireMfa?: boolean;
  mfaSessionToken?: string | null;
  appCheckToken?: string | null;
  enforceAppCheck?: boolean;
  consumeAppCheck?: boolean;
  ipAddress?: string | null;
  nowSec?: number;
  sessionMaxAgeSec?: number;
  reauthMaxAgeSec?: number;
  auditDeny?: boolean;
}

function normalizeRegistryEntry(
  uid: string,
  raw: Record<string, unknown> | undefined
): AdminRegistryEntry | null {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.role !== "string" || typeof raw.status !== "string") return null;
  return {
    uid,
    email: typeof raw.email === "string" ? raw.email : "",
    proxyjobId: typeof raw.proxyjobId === "string" ? raw.proxyjobId : null,
    role: raw.role as AdminRole,
    status: raw.status as AdminRegistryStatus,
    claimsVersion: typeof raw.claimsVersion === "number" ? raw.claimsVersion : 1,
    mfaRequired: raw.mfaRequired !== false,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    createdBy: typeof raw.createdBy === "string" ? raw.createdBy : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    updatedBy: typeof raw.updatedBy === "string" ? raw.updatedBy : "",
    revokedAt: typeof raw.revokedAt === "string" ? raw.revokedAt : null,
    revokedBy: typeof raw.revokedBy === "string" ? raw.revokedBy : null,
    revokeReason: typeof raw.revokeReason === "string" ? raw.revokeReason : null,
    lastVerifiedAt: typeof raw.lastVerifiedAt === "string" ? raw.lastVerifiedAt : null,
  };
}

export function getFirebaseErrorCode(err: unknown): string {
  return err && typeof err === "object" && "code" in err
    ? String((err as { code?: unknown }).code ?? "")
    : "";
}

function mapFirebaseAuthVerifyError(err: unknown): AdminSecurityError {
  if (err instanceof AdminSecurityError) return err;
  const code = getFirebaseErrorCode(err);
  if (code === "auth/id-token-revoked" || code === "auth/user-disabled") {
    return new AdminSecurityError(
      "TOKEN_REVOKED",
      "Session révoquée ou compte désactivé. Veuillez vous reconnecter.",
      401
    );
  }
  return new AdminSecurityError(
    "TOKEN_INVALID",
    "Jeton d'authentification invalide ou expiré.",
    401
  );
}

/**
 * Vérifie de bout en bout une requête ou un jeton administratif côté serveur :
 * 1. Signature + non-révocation Firebase ID Token (`checkRevoked: true`)
 * 2. Firebase App Check (si exigé ou fourni)
 * 3. État réel Firebase Auth (`getUser`: email vérifié, non désactivé, facteurs MFA inscrits, claims synchronisés)
 * 4. Registre serveur immuable client `adminRegistry/{uid}`
 * 5. MFA actif sur la session (`sign_in_second_factor`), expiration 8h / réauth 5m et permission RBAC.
 */
export async function verifyAdminRequest(
  idToken: string | null | undefined,
  options: VerifyAdminRequestOptions = {},
  deps: AdminServerDeps = getDefaultAdminServerDeps()
): Promise<VerifiedAdminContext> {
  const token = typeof idToken === "string" ? idToken.trim() : "";
  if (!token) {
    throw new AdminSecurityError(
      "UNAUTHENTICATED",
      "Authentification administrateur requise.",
      401
    );
  }

  let appCheckVerified = false;
  const enforceAppCheck =
    options.enforceAppCheck ?? process.env.FIREBASE_APPCHECK_ENFORCE === "true";
  const appCheckToken = options.appCheckToken?.trim() || "";
  if (enforceAppCheck && !appCheckToken) {
    throw new AdminSecurityError(
      "APPCHECK_REQUIRED",
      "Jeton Firebase App Check manquant.",
      403
    );
  }
  if (appCheckToken) {
    try {
      const verifyFn = deps.appCheck.verifyToken as (
        token: string,
        opts?: { consume?: boolean }
      ) => Promise<unknown>;
      if (options.consumeAppCheck) {
        await verifyFn.call(deps.appCheck, appCheckToken, { consume: true });
      } else {
        await verifyFn.call(deps.appCheck, appCheckToken);
      }
      appCheckVerified = true;
    } catch {
      throw new AdminSecurityError(
        "APPCHECK_INVALID",
        "Vérification Firebase App Check refusée.",
        403
      );
    }
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await deps.auth.verifyIdToken(token, true);
  } catch (err) {
    throw mapFirebaseAuthVerifyError(err);
  }

  let userRecord: UserRecord;
  try {
    userRecord = await deps.auth.getUser(decoded.uid);
  } catch (err) {
    if (getFirebaseErrorCode(err) === "auth/user-not-found") {
      throw new AdminSecurityError(
        "UNAUTHENTICATED",
        "Compte Firebase Auth introuvable.",
        401
      );
    }
    throw err;
  }

  const tokenClaimsObj = extractAdminClaims(decoded as unknown as Record<string, unknown>);
  const authTimeSec = typeof decoded.auth_time === "number" ? decoded.auth_time : 0;

  const [registrySnap, userDocSnap, serverTotpEnrolled, serverMfaProof] = await Promise.all([
    deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(decoded.uid).get(),
    deps.db.collection("users").doc(decoded.uid).get(),
    hasActiveServerTotpEnrollment(decoded.uid, { db: deps.db }),
    options.mfaSessionToken && tokenClaimsObj
      ? verifyServerMfaSessionToken(
          options.mfaSessionToken,
          {
            uid: decoded.uid,
            claimsVersion: tokenClaimsObj.claimsVersion,
            authTimeSec,
            nowSec: options.nowSec,
          },
          { db: deps.db, masterKey: deps.mfaMasterKey }
        )
      : Promise.resolve(null),
  ]);

  const registryEntry = registrySnap.exists
    ? normalizeRegistryEntry(decoded.uid, registrySnap.data() as Record<string, unknown>)
    : null;
  const userData = userDocSnap.exists ? userDocSnap.data() : undefined;
  const rawUserPjId = userData?.proxyjob_id ?? userData?.proxyjobId;
  const proxyjobId =
    typeof rawUserPjId === "string"
      ? rawUserPjId
      : registryEntry?.proxyjobId ?? null;

  try {
    const verified = assertAdminIdentityRules({
      uid: decoded.uid,
      email: userRecord.email ?? decoded.email ?? null,
      emailVerified: Boolean(userRecord.emailVerified && decoded.email_verified),
      disabled: Boolean(userRecord.disabled),
      tokenClaims: decoded as unknown as Record<string, unknown>,
      userRecordClaims: userRecord.customClaims ?? null,
      authTimeSec,
      signInSecondFactor: decoded.firebase?.sign_in_second_factor ?? null,
      enrolledMfaCount: userRecord.multiFactor?.enrolledFactors?.length ?? 0,
      serverTotpEnrolled,
      serverMfaProof,
      registryEntry,
      nowSec: options.nowSec,
      requireMfa: options.requireMfa,
      requireRecentAuth: options.requireRecentAuth,
      sessionMaxAgeSec: options.sessionMaxAgeSec ?? ADMIN_SESSION_MAX_AGE_SEC,
      reauthMaxAgeSec: options.reauthMaxAgeSec ?? ADMIN_REAUTH_MAX_AGE_SEC,
      requiredPermission: options.permission,
    });

    return {
      ...verified,
      proxyjobId,
      registryEntry: registryEntry!,
      appCheckVerified,
      serverTotpEnrolled,
      mfaSessionId: serverMfaProof?.sessionId ?? null,
    };
  } catch (err) {
    if (options.auditDeny !== false && err instanceof AdminSecurityError) {
      const claims = extractAdminClaims(decoded as unknown as Record<string, unknown>);
      await writeAdminAuditLog(
        {
          adminUid: decoded.uid,
          adminEmail: userRecord.email ?? decoded.email ?? null,
          adminProxyjobId: proxyjobId,
          adminRole: claims?.adminRole ?? "unassigned",
          action: "admin.access_denied",
          targetType: "admin_session",
          targetId: decoded.uid,
          reason: options.permission
            ? `Accès refusé sur permission ${options.permission}`
            : "Échec de vérification d'identité administrative",
          outcome: "denied",
          ipAddress: options.ipAddress ?? null,
          errorCode: err.code,
        },
        deps
      ).catch(() => undefined);
    }
    throw err;
  }
}

async function countActiveSuperAdmins(deps: AdminServerDeps): Promise<number> {
  const snap = await deps.db
    .collection(ADMIN_REGISTRY_COLLECTION)
    .where("role", "==", "super_admin")
    .where("status", "==", "active")
    .get();
  return snap.size;
}

export interface AssignAdminRoleParams {
  actorToken: string;
  targetUid: string;
  newRole: AdminRole;
  reason: string;
  allowPendingMfaSetup?: boolean;
  mfaSessionToken?: string | null;
  appCheckToken?: string | null;
  ipAddress?: string | null;
  nowSec?: number;
}

export async function assignAdminRoleSecure(
  params: AssignAdminRoleParams,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
): Promise<{
  targetUid: string;
  role: AdminRole;
  claimsVersion: number;
  auditLogId: string;
  pendingMfaEnrollment: boolean;
}> {
  const actor = await verifyAdminRequest(
    params.actorToken,
    {
      permission: "admin.roles_manage",
      requireRecentAuth: true,
      mfaSessionToken: params.mfaSessionToken,
      appCheckToken: params.appCheckToken,
      ipAddress: params.ipAddress,
      nowSec: params.nowSec,
    },
    deps
  );

  const reason = validateAdminActionReason(params.reason);
  const targetUid = params.targetUid.trim();
  if (!targetUid) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant cible manquant.", 400);
  }

  let targetUser: UserRecord;
  try {
    targetUser = await deps.auth.getUser(targetUid);
  } catch (err) {
    if (getFirebaseErrorCode(err) === "auth/user-not-found") {
      throw new AdminSecurityError(
        "TARGET_NOT_FOUND",
        "Le compte cible n'existe pas dans Firebase Authentication.",
        404
      );
    }
    throw err;
  }

  const targetServerTotp = await hasActiveServerTotpEnrollment(targetUid, { db: deps.db });
  const enrolledMfaCount =
    (targetUser.multiFactor?.enrolledFactors?.length ?? 0) + (targetServerTotp ? 1 : 0);
  const { normalizedEmail, pendingMfaEnrollment } = assertEligibleAdminTargetUser({
    disabled: targetUser.disabled,
    email: targetUser.email,
    emailVerified: targetUser.emailVerified,
    enrolledMfaCount,
    allowPendingMfaSetup: params.allowPendingMfaSetup,
  });

  const [targetRegistrySnap, targetUserDocSnap, activeSuperAdminCount] = await Promise.all([
    deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).get(),
    deps.db.collection("users").doc(targetUid).get(),
    countActiveSuperAdmins(deps),
  ]);

  const currentEntry = targetRegistrySnap.exists
    ? normalizeRegistryEntry(targetUid, targetRegistrySnap.data() as Record<string, unknown>)
    : null;

  assertCanManageAdminRole({
    actorRole: actor.role,
    actorUid: actor.uid,
    targetUid,
    targetCurrentRole: currentEntry?.role ?? null,
    targetCurrentStatus: currentEntry?.status ?? null,
    nextRole: params.newRole,
    nextStatus: "active",
    activeSuperAdminCount,
  });

  const nextClaimsVersion = (currentEntry?.claimsVersion ?? 0) + 1;
  const nowIso = new Date((params.nowSec ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();
  const targetUserData = targetUserDocSnap.exists ? targetUserDocSnap.data() : undefined;
  const rawTargetPjId = targetUserData?.proxyjob_id ?? targetUserData?.proxyjobId;
  const targetProxyjobId =
    typeof rawTargetPjId === "string"
      ? rawTargetPjId
      : currentEntry?.proxyjobId ?? null;

  const updatedRegistry: AdminRegistryEntry = {
    uid: targetUid,
    email: normalizedEmail,
    proxyjobId: targetProxyjobId,
    role: params.newRole,
    status: "active",
    claimsVersion: nextClaimsVersion,
    mfaRequired: true,
    createdAt: currentEntry?.createdAt || nowIso,
    createdBy: currentEntry?.createdBy || actor.uid,
    updatedAt: nowIso,
    updatedBy: actor.uid,
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
  };

  await deps.auth.setCustomUserClaims(targetUid, {
    admin: true,
    adminRole: params.newRole,
    claimsVersion: nextClaimsVersion,
  });
  await deps.auth.revokeRefreshTokens(targetUid);
  await deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).set(updatedRegistry);

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "admin.role_assign",
      targetType: "admin_account",
      targetId: targetUid,
      previousValue: currentEntry
        ? {
            role: currentEntry.role,
            status: currentEntry.status,
            claimsVersion: currentEntry.claimsVersion,
          }
        : null,
      newValue: {
        role: params.newRole,
        status: "active",
        claimsVersion: nextClaimsVersion,
        pendingMfaEnrollment,
      },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return {
    targetUid,
    role: params.newRole,
    claimsVersion: nextClaimsVersion,
    auditLogId,
    pendingMfaEnrollment,
  };
}

export interface RevokeAdminAccessParams {
  actorToken: string;
  targetUid: string;
  mode: "suspended" | "revoked";
  reason: string;
  mfaSessionToken?: string | null;
  appCheckToken?: string | null;
  ipAddress?: string | null;
  nowSec?: number;
}

export async function revokeAdminAccessSecure(
  params: RevokeAdminAccessParams,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
): Promise<{ targetUid: string; status: "suspended" | "revoked"; auditLogId: string }> {
  const actor = await verifyAdminRequest(
    params.actorToken,
    {
      permission: "admin.roles_manage",
      requireRecentAuth: true,
      mfaSessionToken: params.mfaSessionToken,
      appCheckToken: params.appCheckToken,
      ipAddress: params.ipAddress,
      nowSec: params.nowSec,
    },
    deps
  );

  const reason = validateAdminActionReason(params.reason);
  const targetUid = params.targetUid.trim();
  if (!targetUid) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant cible manquant.", 400);
  }

  const [targetRegistrySnap, activeSuperAdminCount] = await Promise.all([
    deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).get(),
    countActiveSuperAdmins(deps),
  ]);

  const currentEntry = targetRegistrySnap.exists
    ? normalizeRegistryEntry(targetUid, targetRegistrySnap.data() as Record<string, unknown>)
    : null;

  assertCanManageAdminRole({
    actorRole: actor.role,
    actorUid: actor.uid,
    targetUid,
    targetCurrentRole: currentEntry?.role ?? null,
    targetCurrentStatus: currentEntry?.status ?? null,
    nextRole: currentEntry?.role ?? null,
    nextStatus: params.mode,
    activeSuperAdminCount,
  });

  const nextClaimsVersion = (currentEntry?.claimsVersion ?? 1) + 1;
  const nowIso = new Date((params.nowSec ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();

  await deps.auth.setCustomUserClaims(targetUid, {
    admin: false,
    adminRole: null,
    claimsVersion: nextClaimsVersion,
  });
  await deps.auth.revokeRefreshTokens(targetUid);
  await revokeAllServerMfaSessionsForUid(targetUid, { db: deps.db }).catch(() => undefined);

  if (currentEntry) {
    await deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).set({
      ...currentEntry,
      status: params.mode,
      claimsVersion: nextClaimsVersion,
      updatedAt: nowIso,
      updatedBy: actor.uid,
      revokedAt: nowIso,
      revokedBy: actor.uid,
      revokeReason: reason,
    });
  }

  // Défense en profondeur : supprime l'ancien document `admins/{uid}` hérité avant la Phase 3.
  await deps.db.collection("admins").doc(targetUid).delete().catch(() => undefined);

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: params.mode === "suspended" ? "admin.access_suspend" : "admin.access_revoke",
      targetType: "admin_account",
      targetId: targetUid,
      previousValue: currentEntry
        ? { role: currentEntry.role, status: currentEntry.status, claimsVersion: currentEntry.claimsVersion }
        : null,
      newValue: { status: params.mode, claimsVersion: nextClaimsVersion },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return {
    targetUid,
    status: params.mode,
    auditLogId,
  };
}

export async function resetAdminMfaBySuperAdminSecure(
  params: {
    actorToken: string;
    targetUid: string;
    reason: string;
    mfaSessionToken?: string | null;
    appCheckToken?: string | null;
    ipAddress?: string | null;
    nowSec?: number;
  },
  deps: AdminServerDeps = getDefaultAdminServerDeps()
): Promise<{ targetUid: string; reset: boolean; auditLogId: string }> {
  const actor = await verifyAdminRequest(
    params.actorToken,
    {
      permission: "admin.roles_manage",
      requireRecentAuth: true,
      mfaSessionToken: params.mfaSessionToken,
      appCheckToken: params.appCheckToken,
      ipAddress: params.ipAddress,
      nowSec: params.nowSec,
    },
    deps
  );

  const reason = validateAdminActionReason(params.reason);
  const targetUid = params.targetUid.trim();
  if (!targetUid) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Identifiant cible manquant.", 400);
  }
  if (targetUid === actor.uid) {
    throw new AdminSecurityError(
      "CANNOT_MODERATE_ADMIN",
      "Utilisez la rotation MFA de votre propre session plutôt qu'une réinitialisation administrateur.",
      409
    );
  }

  const regSnap = await deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(targetUid).get();
  if (!regSnap.exists) {
    throw new AdminSecurityError("TARGET_NOT_FOUND", "Membre administrateur introuvable.", 404);
  }

  const { resetAdminMfaSecretDoc } = await import("./admin-mfa.server");
  const hadSecret = await resetAdminMfaSecretDoc(targetUid, { db: deps.db });
  await deps.auth.revokeRefreshTokens(targetUid).catch(() => undefined);

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "admin.mfa_reset",
      targetType: "admin_account",
      targetId: targetUid,
      previousValue: { mfaEnrolled: hadSecret },
      newValue: { mfaEnrolled: false },
      reason,
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return { targetUid, reset: true, auditLogId };
}

export interface EmergencyLockdownParams {
  actorToken: string;
  reason: string;
  confirmationPhrase: string;
  scope?: "all_other_admins" | "non_super_admins";
  mfaSessionToken?: string | null;
  appCheckToken?: string | null;
  ipAddress?: string | null;
  nowSec?: number;
}

export async function emergencyAdminLockdownSecure(
  params: EmergencyLockdownParams,
  deps: AdminServerDeps = getDefaultAdminServerDeps()
): Promise<{ suspendedCount: number; suspendedUids: string[]; failedUids?: string[]; auditLogId: string }> {
  const actor = await verifyAdminRequest(
    params.actorToken,
    {
      permission: "admin.emergency_lockdown",
      requireRecentAuth: true,
      mfaSessionToken: params.mfaSessionToken,
      appCheckToken: params.appCheckToken,
      ipAddress: params.ipAddress,
      nowSec: params.nowSec,
    },
    deps
  );

  if (params.confirmationPhrase !== "LOCKDOWN_PROXYJOB_ADMIN") {
    throw new AdminSecurityError(
      "CONFIRMATION_REQUIRED",
      "Phrase de confirmation explicite invalide pour le verrouillage d'urgence.",
      400
    );
  }

  const reason = validateAdminActionReason(params.reason, 10);
  const scope = params.scope ?? "all_other_admins";
  const nowIso = new Date((params.nowSec ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();

  const activeSnap = await deps.db
    .collection(ADMIN_REGISTRY_COLLECTION)
    .where("status", "==", "active")
    .get();

  const suspendedUids: string[] = [];
  const failedUids: string[] = [];

  for (const docSnap of activeSnap.docs) {
    const entry = normalizeRegistryEntry(docSnap.id, docSnap.data() as Record<string, unknown>);
    if (!entry) continue;
    if (entry.uid === actor.uid) continue;
    if (scope === "non_super_admins" && entry.role === "super_admin") continue;

    try {
      const nextVersion = entry.claimsVersion + 1;
      await deps.auth.setCustomUserClaims(entry.uid, {
        admin: false,
        adminRole: null,
        claimsVersion: nextVersion,
      });
      await deps.auth.revokeRefreshTokens(entry.uid);
      await revokeAllServerMfaSessionsForUid(entry.uid, { db: deps.db }).catch(() => undefined);
      await docSnap.ref.set({
        ...entry,
        status: "suspended" satisfies AdminRegistryStatus,
        claimsVersion: nextVersion,
        updatedAt: nowIso,
        updatedBy: actor.uid,
        revokedAt: nowIso,
        revokedBy: actor.uid,
        revokeReason: `[URGENCE] ${reason}`,
      });
      await deps.db.collection("admins").doc(entry.uid).delete().catch(() => undefined);
      suspendedUids.push(entry.uid);
    } catch {
      failedUids.push(entry.uid);
    }
  }

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: actor.uid,
      adminEmail: actor.email,
      adminProxyjobId: actor.proxyjobId,
      adminRole: actor.role,
      action: "admin.emergency_lockdown",
      targetType: "system",
      targetId: scope,
      previousValue: null,
      newValue: { suspendedCount: suspendedUids.length, suspendedUids, failedUids, scope },
      reason,
      outcome: failedUids.length === 0 ? "allowed" : "error",
      ipAddress: params.ipAddress ?? null,
    },
    deps
  );

  return {
    suspendedCount: suspendedUids.length,
    suspendedUids,
    ...(failedUids.length > 0 ? { failedUids } : {}),
    auditLogId,
  };
}

export function extractBearerToken(req: Pick<NextRequest, "headers">): string | null {
  const raw = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match?.[1]?.trim() || null;
}

export function mapAdminSecurityErrorToHttp(
  err: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  const headers = {
    "Cache-Control": "no-store",
    ...extraHeaders,
  };
  if (err instanceof AdminSecurityError) {
    return Response.json(
      {
        error: err.message,
        code: err.code,
      },
      {
        status: err.status,
        headers,
      }
    );
  }
  return Response.json(
    {
      error: "Erreur interne lors du contrôle d'accès administratif.",
      code: "INTERNAL_SECURITY_ERROR",
    },
    {
      status: 500,
      headers,
    }
  );
}
