import "dotenv/config";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Auth, UserRecord } from "firebase-admin/auth";
import { adminAppCheck, adminAuth, adminDb } from "../lib/firebase-admin";
import {
  ADMIN_REGISTRY_COLLECTION,
  type AdminServerDeps,
  getFirebaseErrorCode,
  writeAdminAuditLog,
} from "../lib/admin-auth.server";
import {
  AdminSecurityError,
  assertEligibleAdminTargetUser,
  type AdminRegistryEntry,
} from "../lib/admin-security";
import { hasActiveServerTotpEnrollment } from "../lib/admin-mfa.server";

export interface BootstrapSuperAdminInput {
  uid?: string;
  email?: string;
  confirm: string;
  reason?: string;
  allowAdditional?: boolean;
  allowPendingMfaSetup?: boolean;
}

export interface BootstrapSuperAdminDeps {
  auth: Pick<Auth, "getUser" | "getUserByEmail" | "setCustomUserClaims" | "revokeRefreshTokens"> &
    AdminServerDeps["auth"];
  appCheck: AdminServerDeps["appCheck"];
  db: Firestore;
  getServerTimestamp: () => unknown;
}

function getDefaultBootstrapDeps(): BootstrapSuperAdminDeps {
  return {
    auth: adminAuth,
    appCheck: adminAppCheck,
    db: adminDb,
    getServerTimestamp: () => FieldValue.serverTimestamp(),
  };
}

/**
 * Initialise manuellement le premier Super Administrateur dans un environnement de confiance.
 * Ne doit jamais être exposé via une route d'inscription publique.
 */
export async function bootstrapFirstSuperAdmin(
  input: BootstrapSuperAdminInput,
  deps: BootstrapSuperAdminDeps = getDefaultBootstrapDeps()
): Promise<{
  uid: string;
  email: string;
  claimsVersion: number;
  auditLogId: string;
  pendingMfaEnrollment: boolean;
}> {
  if (input.confirm !== "BOOTSTRAP_SUPER_ADMIN") {
    throw new AdminSecurityError(
      "CONFIRMATION_REQUIRED",
      "Confirmation explicite manquante (--confirm=BOOTSTRAP_SUPER_ADMIN).",
      400
    );
  }

  const uidArg = input.uid?.trim();
  const emailArg = input.email?.trim().toLowerCase();
  if (!uidArg && !emailArg) {
    throw new AdminSecurityError(
      "TARGET_NOT_FOUND",
      "Spécifiez --uid=<UID_FIREBASE> ou --email=<EMAIL_VERIFIE>.",
      400
    );
  }

  let userRecord: UserRecord;
  try {
    userRecord = uidArg
      ? await deps.auth.getUser(uidArg)
      : await deps.auth.getUserByEmail(emailArg!);
  } catch (err) {
    if (getFirebaseErrorCode(err) === "auth/user-not-found") {
      throw new AdminSecurityError(
        "TARGET_NOT_FOUND",
        "Utilisateur Firebase Auth introuvable. Créez d'abord le compte via Firebase Auth avec une adresse e-mail vérifiée.",
        404
      );
    }
    throw err;
  }

  const serverTotp = await hasActiveServerTotpEnrollment(userRecord.uid, { db: deps.db });
  const enrolledMfaCount =
    (userRecord.multiFactor?.enrolledFactors?.length ?? 0) + (serverTotp ? 1 : 0);
  const { normalizedEmail, pendingMfaEnrollment } = assertEligibleAdminTargetUser({
    disabled: userRecord.disabled,
    email: userRecord.email,
    emailVerified: userRecord.emailVerified,
    enrolledMfaCount,
    allowPendingMfaSetup: input.allowPendingMfaSetup,
  });

  const existingSuperAdmins = await deps.db
    .collection(ADMIN_REGISTRY_COLLECTION)
    .where("role", "==", "super_admin")
    .where("status", "==", "active")
    .get();

  const otherSuperAdmins = existingSuperAdmins.docs.filter((d) => d.id !== userRecord.uid);
  if (otherSuperAdmins.length > 0 && !input.allowAdditional) {
    throw new AdminSecurityError(
      "SUPER_ADMIN_ALREADY_EXISTS",
      "Un Super Administrateur actif existe déjà. Utilisez ProxyJob Admin ou passez --allow-additional=true.",
      409
    );
  }

  const [existingEntrySnap, userDocSnap] = await Promise.all([
    deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(userRecord.uid).get(),
    deps.db.collection("users").doc(userRecord.uid).get(),
  ]);

  const prevData = existingEntrySnap.exists
    ? (existingEntrySnap.data() as Partial<AdminRegistryEntry>)
    : null;
  const nextClaimsVersion =
    typeof prevData?.claimsVersion === "number" && prevData.claimsVersion >= 1
      ? prevData.claimsVersion + 1
      : 1;
  const userDocData = userDocSnap.exists ? userDocSnap.data() : undefined;
  const rawPjId = userDocData?.proxyjob_id ?? userDocData?.proxyjobId;
  const proxyjobId = typeof rawPjId === "string" ? rawPjId : null;

  const nowIso = new Date().toISOString();
  const registryEntry: AdminRegistryEntry = {
    uid: userRecord.uid,
    email: normalizedEmail,
    proxyjobId,
    role: "super_admin",
    status: "active",
    claimsVersion: nextClaimsVersion,
    mfaRequired: true,
    createdAt: prevData?.createdAt || nowIso,
    createdBy: prevData?.createdBy || "cli:bootstrap-super-admin",
    updatedAt: nowIso,
    updatedBy: "cli:bootstrap-super-admin",
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
  };

  await deps.auth.setCustomUserClaims(userRecord.uid, {
    admin: true,
    adminRole: "super_admin",
    claimsVersion: nextClaimsVersion,
  });
  await deps.auth.revokeRefreshTokens(userRecord.uid);
  await deps.db.collection(ADMIN_REGISTRY_COLLECTION).doc(userRecord.uid).set(registryEntry);

  const auditLogId = await writeAdminAuditLog(
    {
      adminUid: "cli:bootstrap-super-admin",
      adminEmail: registryEntry.email,
      adminProxyjobId: proxyjobId,
      adminRole: "super_admin",
      action: "admin.super_admin_bootstrap",
      targetType: "admin_account",
      targetId: userRecord.uid,
      previousValue: prevData
        ? { role: prevData.role ?? null, status: prevData.status ?? null }
        : null,
      newValue: {
        role: "super_admin",
        status: "active",
        claimsVersion: nextClaimsVersion,
        pendingMfaEnrollment,
      },
      reason:
        input.reason?.trim() ||
        "Initialisation sécurisée manuelle du Super Administrateur ProxyJob",
      outcome: "allowed",
    },
    deps
  );

  return {
    uid: userRecord.uid,
    email: registryEntry.email,
    claimsVersion: nextClaimsVersion,
    auditLogId,
    pendingMfaEnrollment,
  };
}

function parseCliFlag(flagName: string): string | undefined {
  const prefix = `--${flagName}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  bootstrapFirstSuperAdmin({
    uid: parseCliFlag("uid"),
    email: parseCliFlag("email"),
    confirm: parseCliFlag("confirm") ?? "",
    reason: parseCliFlag("reason"),
    allowAdditional: parseCliFlag("allow-additional") === "true",
    allowPendingMfaSetup: parseCliFlag("allow-pending-mfa") === "true",
  })
    .then((result) => {
      console.log(
        JSON.stringify(
          {
            ok: true,
            uid: result.uid,
            email: result.email,
            role: "super_admin",
            claimsVersion: result.claimsVersion,
            auditLogId: result.auditLogId,
            pendingMfaEnrollment: result.pendingMfaEnrollment,
          },
          null,
          2
        )
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(
        err instanceof AdminSecurityError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : "Erreur lors de l'initialisation Super Admin."
      );
      process.exit(1);
    });
}
