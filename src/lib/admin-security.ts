export const ADMIN_ROLES = [
  "super_admin",
  "admin",
  "moderator",
  "support",
  "finance_manager",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  "dashboard.read",
  "users.read",
  "users.read_pii",
  "users.warn",
  "users.suspend",
  "users.reactivate",
  "users.ban",
  "users.delete_permanent",
  "reports.read",
  "reports.review",
  "reports.resolve",
  "offers.read",
  "offers.moderate",
  "finance.read",
  "finance.write",
  "config.read",
  "config.write",
  "config.write_critical",
  "admin.team_read",
  "admin.roles_manage",
  "admin.emergency_lockdown",
  "audit.read",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export type AdminRegistryStatus = "active" | "suspended" | "revoked";

export interface AdminCustomClaims {
  admin: true;
  adminRole: AdminRole;
  claimsVersion: number;
}

export interface AdminRegistryEntry {
  uid: string;
  email: string;
  proxyjobId: string | null;
  role: AdminRole;
  status: AdminRegistryStatus;
  claimsVersion: number;
  mfaRequired: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revokeReason?: string | null;
  lastVerifiedAt?: string | null;
}

export type AdminAuditOutcome = "allowed" | "denied" | "error";

export type AdminAuditAction =
  | "admin.session_verify"
  | "admin.session_revoke"
  | "admin.access_denied"
  | "admin.super_admin_bootstrap"
  | "admin.role_assign"
  | "admin.access_suspend"
  | "admin.access_revoke"
  | "admin.emergency_lockdown"
  | "admin.mfa_enroll_start"
  | "admin.mfa_enroll_confirm"
  | "admin.mfa_verify_success"
  | "admin.mfa_verify_failed"
  | "admin.mfa_lockout"
  | "admin.mfa_recovery_used"
  | "admin.mfa_reset"
  | "admin.system_cleanup"
  | "users.warn"
  | "users.suspend"
  | "users.reactivate"
  | "users.ban"
  | "users.delete_permanent"
  | "reports.update"
  | "feedback.update"
  | "offers.moderate"
  | "finance.adjustment"
  | "config.update"
  | "config.update_critical";

/**
 * Durée maximale d'une session administrative avant exigence de reconnexion (8 heures).
 */
export const ADMIN_SESSION_MAX_AGE_SEC = 8 * 60 * 60;

/**
 * Fenêtre maximale depuis la dernière authentification forte pour une opération critique (5 minutes).
 */
export const ADMIN_REAUTH_MAX_AGE_SEC = 5 * 60;

/**
 * Longueur minimale et maximale des motifs obligatoires d'audit.
 */
export const ADMIN_REASON_MIN_LENGTH = 5;
export const ADMIN_REASON_MAX_LENGTH = 500;

/**
 * Matrice stricte de moindre privilège par rôle administratif.
 * - `moderator`: modération signalements, offres et avertissements/suspensions temporaires (aucun accès financier ni suppression ni gestion d'équipe).
 * - `support`: lecture utilisateurs/signalements/prestations pour assistance (aucune suspension, aucun bannissement, aucune suppression, aucune finance).
 * - `finance_manager`: lecture et opérations financières + lecture tableau de bord/audit (aucun bannissement, aucune suppression, aucune gestion de rôles).
 * - `admin`: gestion opérationnelle avancée (hors gestion des rôles administratifs, suppressions définitives de comptes et verrouillage d'urgence).
 * - `super_admin`: contrôle complet incluant attribution/révocation des rôles et verrouillage d'urgence.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AdminRole, ReadonlySet<AdminPermission>>> = {
  super_admin: new Set<AdminPermission>(ADMIN_PERMISSIONS),
  admin: new Set<AdminPermission>([
    "dashboard.read",
    "users.read",
    "users.read_pii",
    "users.warn",
    "users.suspend",
    "users.reactivate",
    "users.ban",
    "reports.read",
    "reports.review",
    "reports.resolve",
    "offers.read",
    "offers.moderate",
    "finance.read",
    "config.read",
    "config.write",
    "admin.team_read",
    "audit.read",
  ]),
  moderator: new Set<AdminPermission>([
    "dashboard.read",
    "users.read",
    "users.warn",
    "users.suspend",
    "users.reactivate",
    "reports.read",
    "reports.review",
    "reports.resolve",
    "offers.read",
    "offers.moderate",
    "audit.read",
  ]),
  support: new Set<AdminPermission>([
    "dashboard.read",
    "users.read",
    "users.read_pii",
    "reports.read",
    "reports.review",
    "offers.read",
  ]),
  finance_manager: new Set<AdminPermission>([
    "dashboard.read",
    "users.read",
    "offers.read",
    "finance.read",
    "finance.write",
    "audit.read",
  ]),
};

export type AdminSecurityErrorCode =
  | "UNAUTHENTICATED"
  | "TOKEN_INVALID"
  | "TOKEN_REVOKED"
  | "APPCHECK_REQUIRED"
  | "APPCHECK_INVALID"
  | "FORBIDDEN_ORIGIN"
  | "AUTH_USER_DISABLED"
  | "EMAIL_NOT_VERIFIED"
  | "SYNTHETIC_EMAIL_FORBIDDEN"
  | "MISSING_ADMIN_CLAIMS"
  | "ADMIN_ACCESS_INACTIVE"
  | "CLAIMS_REGISTRY_MISMATCH"
  | "MFA_NOT_ENROLLED"
  | "MFA_REQUIRED"
  | "MFA_CODE_INVALID"
  | "MFA_REPLAY_DETECTED"
  | "MFA_LOCKED_OUT"
  | "MFA_SESSION_INVALID"
  | "MFA_ALREADY_ENROLLED"
  | "MFA_MASTER_KEY_MISSING"
  | "SESSION_EXPIRED"
  | "REAUTH_REQUIRED"
  | "INSUFFICIENT_PERMISSION"
  | "INVALID_ROLE"
  | "INVALID_REASON"
  | "INVALID_INPUT"
  | "INVALID_AMOUNT"
  | "INSUFFICIENT_BALANCE"
  | "ADMIN_CANNOT_COMPLETE_OFFER"
  | "CANNOT_MODERATE_ADMIN"
  | "LAST_SUPER_ADMIN_PROTECTED"
  | "TARGET_NOT_FOUND"
  | "RESOURCE_NOT_FOUND"
  | "SUPER_ADMIN_ALREADY_EXISTS"
  | "CONFIRMATION_REQUIRED";

export class AdminSecurityError extends Error {
  readonly code: AdminSecurityErrorCode;
  readonly status: number;

  constructor(code: AdminSecurityErrorCode, message: string, status = 403) {
    super(message);
    this.name = "AdminSecurityError";
    this.code = code;
    this.status = status;
  }
}

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);
}

export function getRolePermissions(role: AdminRole): readonly AdminPermission[] {
  return Array.from(ROLE_PERMISSIONS[role]);
}

export function hasAdminPermission(role: AdminRole, permission: AdminPermission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function isSyntheticAuthEmail(email: string | null | undefined): boolean {
  if (!email) return true;
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return true;
  return /@(?:[^@]+\.)?(?:proxyjob\.local|proxijob\.app)$/.test(normalized);
}

/**
 * Extrait et valide strictement les Firebase Custom Claims administratifs.
 * Ne se rabat jamais sur un champ Firestore modifiable côté client.
 */
export function extractAdminClaims(
  claims: Record<string, unknown> | null | undefined
): AdminCustomClaims | null {
  if (!claims || typeof claims !== "object") return null;
  if (claims.admin !== true) return null;
  if (!isAdminRole(claims.adminRole)) return null;
  const versionRaw = claims.claimsVersion;
  const claimsVersion =
    typeof versionRaw === "number" && Number.isInteger(versionRaw) && versionRaw >= 1
      ? versionRaw
      : 1;
  return {
    admin: true,
    adminRole: claims.adminRole,
    claimsVersion,
  };
}

export interface ServerMfaProof {
  sessionId: string;
  method: "server_totp" | "server_recovery";
  verifiedAtSec: number;
  expiresAtSec: number;
}

export interface AdminIdentityCheckInput {
  uid: string;
  email?: string | null;
  emailVerified: boolean;
  disabled: boolean;
  tokenClaims: Record<string, unknown>;
  userRecordClaims?: Record<string, unknown> | null;
  authTimeSec: number;
  signInSecondFactor?: string | null;
  enrolledMfaCount: number;
  serverTotpEnrolled?: boolean;
  serverMfaProof?: ServerMfaProof | null;
  registryEntry: AdminRegistryEntry | null;
  nowSec?: number;
  requireMfa?: boolean;
  requireRecentAuth?: boolean;
  sessionMaxAgeSec?: number;
  reauthMaxAgeSec?: number;
  requiredPermission?: AdminPermission;
}

export interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  role: AdminRole;
  permissions: readonly AdminPermission[];
  claimsVersion: number;
  authTimeSec: number;
  sessionExpiresAtSec: number;
  mfaFactor: string | null;
}

/**
 * Vérifie les conditions de base d'un compte Firebase pour tout rôle ou accès administratif.
 */
export function assertEligibleAdminAccountBase(input: {
  disabled: boolean;
  email?: string | null;
  emailVerified: boolean;
}): string {
  if (input.disabled) {
    throw new AdminSecurityError(
      "AUTH_USER_DISABLED",
      "Ce compte administrateur est désactivé.",
      403
    );
  }

  if (isSyntheticAuthEmail(input.email)) {
    throw new AdminSecurityError(
      "SYNTHETIC_EMAIL_FORBIDDEN",
      "Un compte administrateur doit utiliser une adresse e-mail réelle vérifiée.",
      403
    );
  }

  if (!input.emailVerified) {
    throw new AdminSecurityError(
      "EMAIL_NOT_VERIFIED",
      "Adresse e-mail non vérifiée. Accès administrateur refusé.",
      403
    );
  }

  return input.email!.trim().toLowerCase();
}

/**
 * Vérifie l'éligibilité d'un compte cible avant attribution ou initialisation d'un rôle admin.
 */
export function assertEligibleAdminTargetUser(input: {
  disabled: boolean;
  email?: string | null;
  emailVerified: boolean;
  enrolledMfaCount: number;
  allowPendingMfaSetup?: boolean;
}): { normalizedEmail: string; pendingMfaEnrollment: boolean } {
  const normalizedEmail = assertEligibleAdminAccountBase(input);
  if (input.enrolledMfaCount < 1 && !input.allowPendingMfaSetup) {
    throw new AdminSecurityError(
      "MFA_NOT_ENROLLED",
      "Le compte cible doit activer l'authentification multifacteur (MFA) avant l'attribution du rôle (ou activer allowPendingMfaSetup pour une invitation préalable).",
      412
    );
  }
  return {
    normalizedEmail,
    pendingMfaEnrollment: input.enrolledMfaCount < 1,
  };
}

/**
 * Applique toutes les règles de sécurité d'identité administrative (fail-closed).
 */
export function assertAdminIdentityRules(
  input: AdminIdentityCheckInput
): VerifiedAdminIdentity {
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);
  const sessionMaxAgeSec = input.sessionMaxAgeSec ?? ADMIN_SESSION_MAX_AGE_SEC;
  const reauthMaxAgeSec = input.reauthMaxAgeSec ?? ADMIN_REAUTH_MAX_AGE_SEC;
  const requireMfa = input.requireMfa !== false;

  if (!input.uid || !input.uid.trim()) {
    throw new AdminSecurityError("UNAUTHENTICATED", "Session administrative non authentifiée.", 401);
  }

  const normalizedEmail = assertEligibleAdminAccountBase({
    disabled: input.disabled,
    email: input.email,
    emailVerified: input.emailVerified,
  });

  const tokenClaims = extractAdminClaims(input.tokenClaims);
  if (!tokenClaims) {
    throw new AdminSecurityError(
      "MISSING_ADMIN_CLAIMS",
      "Privilèges administratifs absents du jeton d'authentification.",
      403
    );
  }

  if (input.userRecordClaims !== undefined) {
    const authRecordClaims = extractAdminClaims(input.userRecordClaims ?? undefined);
    if (
      !authRecordClaims ||
      authRecordClaims.adminRole !== tokenClaims.adminRole ||
      authRecordClaims.claimsVersion !== tokenClaims.claimsVersion
    ) {
      throw new AdminSecurityError(
        "CLAIMS_REGISTRY_MISMATCH",
        "Les privilèges du jeton ne correspondent plus à l'état actuel du compte. Veuillez vous reconnecter.",
        401
      );
    }
  }

  if (!input.registryEntry || input.registryEntry.status !== "active") {
    throw new AdminSecurityError(
      "ADMIN_ACCESS_INACTIVE",
      "L'accès administratif de ce compte est suspendu, révoqué ou non enregistré.",
      403
    );
  }

  if (
    input.registryEntry.role !== tokenClaims.adminRole ||
    input.registryEntry.claimsVersion !== tokenClaims.claimsVersion
  ) {
    throw new AdminSecurityError(
      "CLAIMS_REGISTRY_MISMATCH",
      "Désynchronisation détectée entre les privilèges et le registre administrateur.",
      403
    );
  }

  const firebaseSecondFactor = input.signInSecondFactor?.trim() || null;
  const totalMfaCount = input.enrolledMfaCount + (input.serverTotpEnrolled ? 1 : 0);
  const validServerProof =
    input.serverMfaProof && input.serverMfaProof.expiresAtSec > nowSec
      ? input.serverMfaProof
      : null;
  const secondFactor = firebaseSecondFactor ?? validServerProof?.method ?? null;

  if (requireMfa && input.registryEntry.mfaRequired !== false) {
    if (totalMfaCount < 1) {
      throw new AdminSecurityError(
        "MFA_NOT_ENROLLED",
        "L'authentification multifacteur (MFA) doit être configurée sur ce compte avant tout accès administrateur.",
        403
      );
    }
    if (!secondFactor) {
      throw new AdminSecurityError(
        "MFA_REQUIRED",
        "Validation multifacteur (MFA) requise pour accéder à l'espace ProxyJob Admin.",
        403
      );
    }
  }

  if (!Number.isFinite(input.authTimeSec) || input.authTimeSec <= 0) {
    throw new AdminSecurityError("SESSION_EXPIRED", "Horodatage de session invalide.", 401);
  }

  if (nowSec - input.authTimeSec > sessionMaxAgeSec) {
    throw new AdminSecurityError(
      "SESSION_EXPIRED",
      "La session administrative a expiré. Veuillez vous réauthentifier.",
      401
    );
  }

  if (input.requireRecentAuth) {
    if (nowSec - input.authTimeSec > reauthMaxAgeSec) {
      throw new AdminSecurityError(
        "REAUTH_REQUIRED",
        "Cette opération critique nécessite une réauthentification récente (moins de 5 minutes).",
        401
      );
    }
    if (
      !firebaseSecondFactor &&
      validServerProof &&
      nowSec - validServerProof.verifiedAtSec > reauthMaxAgeSec
    ) {
      throw new AdminSecurityError(
        "REAUTH_REQUIRED",
        "Cette opération critique nécessite une revalidation MFA récente (moins de 5 minutes).",
        401
      );
    }
  }

  if (
    input.requiredPermission &&
    !hasAdminPermission(tokenClaims.adminRole, input.requiredPermission)
  ) {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Votre rôle administratif ne dispose pas de la permission requise pour cette action.",
      403
    );
  }

  return {
    uid: input.uid,
    email: normalizedEmail,
    role: tokenClaims.adminRole,
    permissions: getRolePermissions(tokenClaims.adminRole),
    claimsVersion: tokenClaims.claimsVersion,
    authTimeSec: input.authTimeSec,
    sessionExpiresAtSec: input.authTimeSec + sessionMaxAgeSec,
    mfaFactor: secondFactor,
  };
}

/**
 * Nettoie et valide le motif obligatoire d'une opération d'administration ou de modération.
 */
export function validateAdminActionReason(
  rawReason: unknown,
  minLength = ADMIN_REASON_MIN_LENGTH,
  maxLength = ADMIN_REASON_MAX_LENGTH
): string {
  if (typeof rawReason !== "string") {
    throw new AdminSecurityError(
      "INVALID_REASON",
      `Un motif écrit d'au moins ${minLength} caractères est obligatoire pour cette opération.`,
      400
    );
  }

  const sanitized = rawReason.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (sanitized.length < minLength) {
    throw new AdminSecurityError(
      "INVALID_REASON",
      `Le motif doit contenir au moins ${minLength} caractères explicites.`,
      400
    );
  }
  if (sanitized.length > maxLength) {
    throw new AdminSecurityError(
      "INVALID_REASON",
      `Le motif ne doit pas dépasser ${maxLength} caractères.`,
      400
    );
  }
  return sanitized;
}

export interface ManageAdminRoleCheckInput {
  actorRole: AdminRole;
  actorUid: string;
  targetUid: string;
  targetCurrentRole: AdminRole | null;
  targetCurrentStatus: AdminRegistryStatus | null;
  nextRole: AdminRole | null;
  nextStatus: AdminRegistryStatus;
  activeSuperAdminCount: number;
}

/**
 * Vérifie qu'une attribution, rétrogradation ou révocation de rôle respecte
 * la séparation des pouvoirs et ne prive jamais la plateforme de tout `super_admin`.
 */
export function assertCanManageAdminRole(input: ManageAdminRoleCheckInput): void {
  if (input.actorRole !== "super_admin") {
    throw new AdminSecurityError(
      "INSUFFICIENT_PERMISSION",
      "Seul un Super Administrateur peut attribuer, modifier ou révoquer des rôles administratifs.",
      403
    );
  }

  if (input.nextRole !== null && !isAdminRole(input.nextRole)) {
    throw new AdminSecurityError("INVALID_ROLE", "Rôle administratif inconnu.", 400);
  }

  const wasActiveSuperAdmin =
    input.targetCurrentRole === "super_admin" && input.targetCurrentStatus === "active";
  const remainsActiveSuperAdmin =
    input.nextStatus === "active" && input.nextRole === "super_admin";

  if (wasActiveSuperAdmin && !remainsActiveSuperAdmin && input.activeSuperAdminCount <= 1) {
    throw new AdminSecurityError(
      "LAST_SUPER_ADMIN_PROTECTED",
      "Impossible de révoquer ou rétrograder le dernier Super Administrateur actif.",
      409
    );
  }

  if (
    input.actorUid === input.targetUid &&
    input.nextStatus !== "active" &&
    input.activeSuperAdminCount <= 1
  ) {
    throw new AdminSecurityError(
      "LAST_SUPER_ADMIN_PROTECTED",
      "Vous ne pouvez pas désactiver votre propre accès en tant que dernier Super Administrateur.",
      409
    );
  }
}

/**
 * Sérialisation canonique déterministe utilisée pour le calcul de l'empreinte d'intégrité des journaux d'audit.
 */
export function serializeCanonicalAuditPayload(payload: Record<string, unknown>): string {
  const sortValue = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(sortValue);
    if (val && typeof val === "object") {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(val as Record<string, unknown>).sort()) {
        const v = (val as Record<string, unknown>)[key];
        if (v !== undefined) sorted[key] = sortValue(v);
      }
      return sorted;
    }
    return val;
  };
  return JSON.stringify(sortValue(payload));
}
