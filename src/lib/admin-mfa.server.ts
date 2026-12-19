import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";
import {
  ADMIN_SESSION_MAX_AGE_SEC,
  AdminSecurityError,
  type AdminRole,
  type ServerMfaProof,
} from "./admin-security";
import {
  computeAuditIntegrityHash,
  writeAdminAuditLog,
} from "./admin-audit.server";

if (typeof window !== "undefined") {
  throw new Error("admin-mfa.server ne doit jamais être importé côté navigateur.");
}

export const ADMIN_MFA_SECRETS_COLLECTION = "adminMfaSecrets";
export const ADMIN_MFA_SESSIONS_COLLECTION = "adminMfaSessions";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW_STEPS = 1;
const MFA_MAX_FAILED_ATTEMPTS = 5;
const MFA_LOCKOUT_SEC = 15 * 60;
const RECOVERY_CODES_COUNT = 8;

interface RecoveryCodeHashEntry {
  salt: string;
  hash: string;
  used: boolean;
  usedAtIso?: string | null;
}

export interface AdminMfaSecretDoc {
  uid: string;
  status: "pending" | "active";
  encryptedSecret?: string | null;
  pendingEncryptedSecret?: string | null;
  pendingCreatedAtIso?: string | null;
  lastAcceptedStep: number;
  failedAttempts: number;
  lockedUntilSec: number;
  recoveryCodeHashes: RecoveryCodeHashEntry[];
  updatedAtIso: string;
}

export interface AdminMfaDeps {
  db: Firestore;
  getServerTimestamp: () => unknown;
  masterKey?: Buffer;
}

function getDefaultMfaDeps(): AdminMfaDeps {
  return {
    db: adminDb,
    getServerTimestamp: () => FieldValue.serverTimestamp(),
  };
}

let cachedServiceAccountSeed: string | null | undefined;

function readServiceAccountSeed(): string | null {
  if (cachedServiceAccountSeed !== undefined) return cachedServiceAccountSeed;
  const rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (rawEnv) {
    try {
      const parsed = JSON.parse(rawEnv) as { private_key?: string; private_key_id?: string };
      if (parsed.private_key) {
        cachedServiceAccountSeed = `${parsed.private_key_id ?? ""}:${parsed.private_key}`;
        return cachedServiceAccountSeed;
      }
    } catch {
      // Ignore malformed JSON here
    }
  }
  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (gacPath) {
    try {
      const parsed = JSON.parse(readFileSync(gacPath, "utf8")) as {
        private_key?: string;
        private_key_id?: string;
      };
      if (parsed.private_key) {
        cachedServiceAccountSeed = `${parsed.private_key_id ?? ""}:${parsed.private_key}`;
        return cachedServiceAccountSeed;
      }
    } catch {
      // Ignore unreadable file here
    }
  }
  cachedServiceAccountSeed = null;
  return null;
}

function resolveMasterKey(overrideKey?: Buffer): Buffer {
  if (overrideKey) {
    if (overrideKey.length !== 32) {
      throw new AdminSecurityError(
        "MFA_MASTER_KEY_MISSING",
        "La clé de chiffrement MFA doit faire 32 octets.",
        500
      );
    }
    return overrideKey;
  }

  const explicit = process.env.ADMIN_MFA_ENCRYPTION_KEY?.trim();
  if (explicit && explicit.length >= 16) {
    return Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(explicit, "utf8"),
        Buffer.from("proxyjob-admin-mfa-salt-v1", "utf8"),
        Buffer.from("proxyjob-admin-mfa-master-key", "utf8"),
        32
      )
    );
  }

  const isProdRuntime =
    (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") &&
    !process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (!isProdRuntime) {
    const saSeed = readServiceAccountSeed();
    if (saSeed) {
      return Buffer.from(
        hkdfSync(
          "sha256",
          Buffer.from(saSeed, "utf8"),
          Buffer.from("proxyjob-admin-sa-mfa-salt-v1", "utf8"),
          Buffer.from("proxyjob-admin-mfa-master-key", "utf8"),
          32
        )
      );
    }
  }

  throw new AdminSecurityError(
    "MFA_MASTER_KEY_MISSING",
    "Clé maître MFA serveur dédiée manquante (ADMIN_MFA_ENCRYPTION_KEY >= 32 caractères requis en production).",
    500
  );
}

function deriveSubKey(masterKey: Buffer, purpose: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      masterKey,
      Buffer.from("proxyjob-mfa-subkey-salt", "utf8"),
      Buffer.from(purpose, "utf8"),
      32
    )
  );
}

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new AdminSecurityError("MFA_CODE_INVALID", "Secret TOTP Base32 invalide.", 400);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCodeForStep(secretBase32: string, step: number): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  nowSec = Math.floor(Date.now() / 1000),
  windowSteps = TOTP_WINDOW_STEPS
): number | null {
  const normalized = rawCode.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(normalized)) return null;
  const providedBuf = Buffer.from(normalized, "utf8");
  const currentStep = Math.floor(nowSec / TOTP_PERIOD_SEC);

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const candidateStep = currentStep + offset;
    if (candidateStep < 0) continue;
    const expected = generateTotpCodeForStep(secretBase32, candidateStep);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (expectedBuf.length === providedBuf.length && timingSafeEqual(expectedBuf, providedBuf)) {
      return candidateStep;
    }
  }
  return null;
}

function encryptSecret(plaintext: string, masterKey: Buffer): string {
  const aesKey = deriveSubKey(masterKey, "aes-256-gcm-secret");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptSecret(payload: string, masterKey: Buffer): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new AdminSecurityError("MFA_CODE_INVALID", "Secret MFA chiffré corrompu.", 500);
  }
  const aesKey = deriveSubKey(masterKey, "aes-256-gcm-secret");
  const iv = Buffer.from(parts[0]!, "base64url");
  const tag = Buffer.from(parts[1]!, "base64url");
  const encrypted = Buffer.from(parts[2]!, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", aesKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

function hashRecoveryCode(code: string): RecoveryCodeHashEntry {
  const normalized = code.replace(/[\s-]/g, "").toUpperCase();
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(normalized, salt, 32).toString("hex");
  return { salt, hash: derived, used: false, usedAtIso: null };
}

function verifyHashedRecoveryCode(code: string, entry: RecoveryCodeHashEntry): boolean {
  if (entry.used) return false;
  const normalized = code.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{8,16}$/.test(normalized)) return false;
  const expectedBuf = Buffer.from(entry.hash, "hex");
  const actualBuf = scryptSync(normalized, entry.salt, 32);
  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}

function signMfaSessionId(sessionId: string, masterKey: Buffer): string {
  const hmacKey = deriveSubKey(masterKey, "mfa-session-hmac");
  return createHmac("sha256", hmacKey).update(sessionId).digest("hex");
}

export function extractMfaSessionTokenFromHeaders(headers: Headers): string | null {
  return headers.get("x-admin-mfa-session")?.trim() || null;
}

export async function hasActiveServerTotpEnrollment(
  uid: string,
  deps: Pick<AdminMfaDeps, "db"> = getDefaultMfaDeps()
): Promise<boolean> {
  const snap = await deps.db.collection(ADMIN_MFA_SECRETS_COLLECTION).doc(uid).get();
  if (!snap.exists) return false;
  const data = snap.data() as Partial<AdminMfaSecretDoc> | undefined;
  return data?.status === "active" && typeof data.encryptedSecret === "string" && data.encryptedSecret.length > 0;
}

async function issueServerMfaSession(
  params: {
    uid: string;
    claimsVersion: number;
    authTimeSec: number;
    method: "server_totp" | "server_recovery";
    nowSec: number;
  },
  deps: AdminMfaDeps
): Promise<{ token: string; proof: ServerMfaProof }> {
  const masterKey = resolveMasterKey(deps.masterKey);
  const sessionId = randomBytes(18).toString("hex");
  const expiresAtSec = Math.min(
    params.authTimeSec + ADMIN_SESSION_MAX_AGE_SEC,
    params.nowSec + ADMIN_SESSION_MAX_AGE_SEC
  );
  const signature = signMfaSessionId(sessionId, masterKey);
  const payload = {
    sessionId,
    uid: params.uid,
    claimsVersion: params.claimsVersion,
    authTimeSec: params.authTimeSec,
    method: params.method,
    verifiedAtSec: params.nowSec,
    expiresAtSec,
    revoked: false,
  };
  const { algorithm, digest } = computeAuditIntegrityHash(payload);

  await deps.db.collection(ADMIN_MFA_SESSIONS_COLLECTION).doc(sessionId).set({
    ...payload,
    integrityAlgorithm: algorithm,
    integrityHash: digest,
    createdAt: deps.getServerTimestamp(),
  });

  return {
    token: `${sessionId}.${signature}`,
    proof: {
      sessionId,
      method: params.method,
      verifiedAtSec: params.nowSec,
      expiresAtSec,
    },
  };
}

export async function verifyServerMfaSessionToken(
  rawToken: string | null | undefined,
  expected: { uid: string; claimsVersion: number; authTimeSec: number; nowSec?: number },
  deps: Pick<AdminMfaDeps, "db" | "masterKey"> = getDefaultMfaDeps()
): Promise<ServerMfaProof | null> {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [sessionId, sigHex] = parts;
  if (!sessionId || !/^[a-f0-9]{36}$/.test(sessionId) || !sigHex || !/^[a-f0-9]{64}$/.test(sigHex)) {
    return null;
  }

  let masterKey: Buffer;
  try {
    masterKey = resolveMasterKey(deps.masterKey);
  } catch {
    return null;
  }

  const expectedSigHex = signMfaSessionId(sessionId, masterKey);
  const sigBuf = Buffer.from(sigHex, "hex");
  const expectedBuf = Buffer.from(expectedSigHex, "hex");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  const snap = await deps.db.collection(ADMIN_MFA_SESSIONS_COLLECTION).doc(sessionId).get();
  if (!snap.exists) return null;
  const data = snap.data() as Record<string, unknown> | undefined;
  if (!data) return null;

  const nowSec = expected.nowSec ?? Math.floor(Date.now() / 1000);
  if (data.revoked === true) return null;
  if (data.uid !== expected.uid) return null;
  if (data.claimsVersion !== expected.claimsVersion) return null;
  if (data.authTimeSec !== expected.authTimeSec) return null;
  if (typeof data.expiresAtSec !== "number" || data.expiresAtSec <= nowSec) return null;
  if (typeof data.verifiedAtSec !== "number") return null;
  if (data.method !== "server_totp" && data.method !== "server_recovery") return null;

  if (typeof data.integrityHash === "string") {
    const recomputed = computeAuditIntegrityHash(
      {
        sessionId: data.sessionId,
        uid: data.uid,
        claimsVersion: data.claimsVersion,
        authTimeSec: data.authTimeSec,
        method: data.method,
        verifiedAtSec: data.verifiedAtSec,
        expiresAtSec: data.expiresAtSec,
        revoked: false,
      },
      { allowLegacySha256: data.integrityAlgorithm === "sha256" }
    );
    if (data.integrityAlgorithm !== recomputed.algorithm || data.integrityHash !== recomputed.digest) {
      return null;
    }
  }

  return {
    sessionId,
    method: data.method,
    verifiedAtSec: data.verifiedAtSec,
    expiresAtSec: data.expiresAtSec,
  };
}

export async function revokeAllServerMfaSessionsForUid(
  uid: string,
  deps: Pick<AdminMfaDeps, "db"> = getDefaultMfaDeps()
): Promise<number> {
  const snap = await deps.db
    .collection(ADMIN_MFA_SESSIONS_COLLECTION)
    .where("uid", "==", uid)
    .where("revoked", "==", false)
    .get();
  let count = 0;
  for (const doc of snap.docs) {
    await doc.ref.set({
      ...(doc.data() as Record<string, unknown>),
      revoked: true,
      revokedAtIso: new Date().toISOString(),
    });
    count++;
  }
  return count;
}

export async function startAdminMfaEnrollment(
  params: {
    uid: string;
    email: string;
    proxyjobId: string | null;
    role: AdminRole;
    hasValidActiveMfaProof: boolean;
    ipAddress?: string | null;
  },
  deps: AdminMfaDeps = getDefaultMfaDeps()
): Promise<{ otpauthUri: string; secretBase32: string; issuer: string }> {
  const masterKey = resolveMasterKey(deps.masterKey);
  const docRef = deps.db.collection(ADMIN_MFA_SECRETS_COLLECTION).doc(params.uid);
  const snap = await docRef.get();
  const existing = snap.exists ? (snap.data() as Partial<AdminMfaSecretDoc>) : null;

  if (existing?.status === "active" && !params.hasValidActiveMfaProof) {
    throw new AdminSecurityError(
      "MFA_ALREADY_ENROLLED",
      "Un second facteur MFA est déjà actif sur ce compte. Validez d'abord votre TOTP actuel avant toute rotation.",
      409
    );
  }

  const secretBase32 = encodeBase32(randomBytes(20));
  const pendingEncryptedSecret = encryptSecret(secretBase32, masterKey);
  const nowIso = new Date().toISOString();

  await docRef.set({
    uid: params.uid,
    status: existing?.status === "active" ? "active" : "pending",
    encryptedSecret: existing?.encryptedSecret ?? null,
    pendingEncryptedSecret,
    pendingCreatedAtIso: nowIso,
    lastAcceptedStep: typeof existing?.lastAcceptedStep === "number" ? existing.lastAcceptedStep : -1,
    failedAttempts: typeof existing?.failedAttempts === "number" ? existing.failedAttempts : 0,
    lockedUntilSec: typeof existing?.lockedUntilSec === "number" ? existing.lockedUntilSec : 0,
    recoveryCodeHashes: Array.isArray(existing?.recoveryCodeHashes)
      ? existing.recoveryCodeHashes
      : [],
    updatedAtIso: nowIso,
  } satisfies AdminMfaSecretDoc);

  await writeAdminAuditLog(
    {
      adminUid: params.uid,
      adminEmail: params.email,
      adminProxyjobId: params.proxyjobId,
      adminRole: params.role,
      action: "admin.mfa_enroll_start",
      targetType: "admin_account",
      targetId: params.uid,
      reason: "Génération d'un secret TOTP administrateur",
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    {
      db: deps.db,
      getServerTimestamp: deps.getServerTimestamp,
    }
  );

  const issuer = "ProxyJob Admin";
  const label = encodeURIComponent(`${issuer}:${params.email}`);
  const otpauthUri = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

  return { otpauthUri, secretBase32, issuer };
}

export async function confirmAdminMfaEnrollment(
  params: {
    uid: string;
    email: string;
    proxyjobId: string | null;
    role: AdminRole;
    claimsVersion: number;
    authTimeSec: number;
    totpCode: string;
    hasValidActiveMfaProof: boolean;
    ipAddress?: string | null;
    nowSec?: number;
  },
  deps: AdminMfaDeps = getDefaultMfaDeps()
): Promise<{
  activated: true;
  recoveryCodes: string[];
  mfaSessionToken: string;
  expiresAtSec: number;
}> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const masterKey = resolveMasterKey(deps.masterKey);
  const docRef = deps.db.collection(ADMIN_MFA_SECRETS_COLLECTION).doc(params.uid);

  const recoveryCodes: string[] = [];
  const recoveryCodeHashes: RecoveryCodeHashEntry[] = [];
  for (let i = 0; i < RECOVERY_CODES_COUNT; i++) {
    const raw = randomBytes(5).toString("hex").toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    recoveryCodes.push(formatted);
    recoveryCodeHashes.push(hashRecoveryCode(formatted));
  }

  const runEnrollConfirm = async (
    getSnap: () => Promise<DocumentSnapshot>,
    setDoc: (val: AdminMfaSecretDoc) => void | Promise<void>
  ): Promise<{ matchedStep: number; lockedOut: boolean }> => {
    const snap = await getSnap();
    if (!snap.exists) {
      throw new AdminSecurityError(
        "MFA_NOT_ENROLLED",
        "Aucune configuration TOTP en attente n'a été initialisée.",
        400
      );
    }

    const doc = snap.data() as AdminMfaSecretDoc;
    if (doc.status === "active" && !params.hasValidActiveMfaProof) {
      throw new AdminSecurityError(
        "MFA_ALREADY_ENROLLED",
        "La MFA est déjà activée et nécessite une vérification préalable pour rotation.",
        409
      );
    }

    if (doc.lockedUntilSec > nowSec) {
      throw new AdminSecurityError(
        "MFA_LOCKED_OUT",
        "Trop de tentatives MFA invalides. Réessayez plus tard.",
        429
      );
    }

    if (!doc.pendingEncryptedSecret) {
      throw new AdminSecurityError(
        "MFA_NOT_ENROLLED",
        "Aucun secret TOTP en attente à confirmer.",
        400
      );
    }

    const pendingSecret = decryptSecret(doc.pendingEncryptedSecret, masterKey);
    const matchedStep = verifyTotpCode(pendingSecret, params.totpCode, nowSec);
    if (matchedStep === null) {
      const failedAttempts = (doc.failedAttempts ?? 0) + 1;
      const lockedOut = failedAttempts >= MFA_MAX_FAILED_ATTEMPTS;
      const lockedUntilSec = lockedOut ? nowSec + MFA_LOCKOUT_SEC : 0;
      await setDoc({
        ...doc,
        failedAttempts,
        lockedUntilSec,
        updatedAtIso: new Date(nowSec * 1000).toISOString(),
      });
      return { matchedStep: -1, lockedOut };
    }

    const nowIso = new Date(nowSec * 1000).toISOString();
    await setDoc({
      uid: params.uid,
      status: "active",
      encryptedSecret: doc.pendingEncryptedSecret,
      pendingEncryptedSecret: null,
      pendingCreatedAtIso: null,
      lastAcceptedStep: matchedStep,
      failedAttempts: 0,
      lockedUntilSec: 0,
      recoveryCodeHashes,
      updatedAtIso: nowIso,
    } satisfies AdminMfaSecretDoc);
    return { matchedStep, lockedOut: false };
  };

  const enrollOutcome =
    typeof deps.db.runTransaction === "function"
      ? await deps.db.runTransaction((tx) =>
          runEnrollConfirm(
            () => tx.get(docRef),
            (val) => {
              tx.set(docRef, val);
            }
          )
        )
      : await runEnrollConfirm(
          () => docRef.get(),
          async (val) => {
            await docRef.set(val);
          }
        );

  if (enrollOutcome.matchedStep < 0) {
    throw new AdminSecurityError(
      enrollOutcome.lockedOut ? "MFA_LOCKED_OUT" : "MFA_CODE_INVALID",
      enrollOutcome.lockedOut
        ? "Trop de codes TOTP invalides. Verrouillage temporaire de 15 minutes."
        : "Code TOTP invalide. Vérifiez l'heure de votre appareil et réessayez.",
      enrollOutcome.lockedOut ? 429 : 400
    );
  }

  const session = await issueServerMfaSession(
    {
      uid: params.uid,
      claimsVersion: params.claimsVersion,
      authTimeSec: params.authTimeSec,
      method: "server_totp",
      nowSec,
    },
    deps
  );

  await writeAdminAuditLog(
    {
      adminUid: params.uid,
      adminEmail: params.email,
      adminProxyjobId: params.proxyjobId,
      adminRole: params.role,
      action: "admin.mfa_enroll_confirm",
      targetType: "admin_account",
      targetId: params.uid,
      reason: "Activation vérifiée du second facteur TOTP et génération des codes de secours",
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    {
      db: deps.db,
      getServerTimestamp: deps.getServerTimestamp,
    }
  );

  return {
    activated: true,
    recoveryCodes,
    mfaSessionToken: session.token,
    expiresAtSec: session.proof.expiresAtSec,
  };
}

export async function verifyAdminMfaChallenge(
  params: {
    uid: string;
    email: string;
    proxyjobId: string | null;
    role: AdminRole;
    claimsVersion: number;
    authTimeSec: number;
    totpCode?: string | null;
    recoveryCode?: string | null;
    ipAddress?: string | null;
    nowSec?: number;
  },
  deps: AdminMfaDeps = getDefaultMfaDeps()
): Promise<{
  mfaSessionToken: string;
  sessionId: string;
  method: "server_totp" | "server_recovery";
  verifiedAtSec: number;
  expiresAtSec: number;
  remainingRecoveryCodes: number;
}> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const masterKey = resolveMasterKey(deps.masterKey);
  const docRef = deps.db.collection(ADMIN_MFA_SECRETS_COLLECTION).doc(params.uid);
  const auditDeps = {
    db: deps.db,
    getServerTimestamp: deps.getServerTimestamp,
  };

  type ChallengeTxResult =
    | { ok: true; method: "server_totp" | "server_recovery"; remainingRecoveryCodes: number }
    | {
        ok: false;
        code: "MFA_CODE_INVALID" | "MFA_REPLAY_DETECTED" | "MFA_LOCKED_OUT";
        message: string;
        lockedOut: boolean;
      };

  const runChallengeTx = async (
    getSnap: () => Promise<DocumentSnapshot>,
    setDoc: (val: AdminMfaSecretDoc) => void | Promise<void>
  ): Promise<ChallengeTxResult> => {
    const snap = await getSnap();
    if (!snap.exists) {
      throw new AdminSecurityError(
        "MFA_NOT_ENROLLED",
        "Aucun second facteur MFA activé sur ce compte.",
        403
      );
    }

    const doc = snap.data() as AdminMfaSecretDoc;
    if (doc.status !== "active" || !doc.encryptedSecret) {
      throw new AdminSecurityError(
        "MFA_NOT_ENROLLED",
        "L'activation TOTP n'est pas encore finalisée.",
        403
      );
    }

    if (doc.lockedUntilSec > nowSec) {
      throw new AdminSecurityError(
        "MFA_LOCKED_OUT",
        "Compte MFA temporairement verrouillé suite à plusieurs tentatives invalides.",
        429
      );
    }

    const failWithCount = async (
      code: "MFA_CODE_INVALID" | "MFA_REPLAY_DETECTED",
      message: string
    ): Promise<ChallengeTxResult> => {
      const failedAttempts = (doc.failedAttempts ?? 0) + 1;
      const lockedOut = failedAttempts >= MFA_MAX_FAILED_ATTEMPTS;
      const lockedUntilSec = lockedOut ? nowSec + MFA_LOCKOUT_SEC : 0;
      await setDoc({
        ...doc,
        failedAttempts,
        lockedUntilSec,
        updatedAtIso: new Date(nowSec * 1000).toISOString(),
      });
      return { ok: false, code: lockedOut ? "MFA_LOCKED_OUT" : code, message, lockedOut };
    };

    let method: "server_totp" | "server_recovery" = "server_totp";
    let nextStep = doc.lastAcceptedStep;
    const nextRecovery = (doc.recoveryCodeHashes ?? []).map((r) => ({ ...r }));

    if (params.recoveryCode?.trim()) {
      const matchIndex = nextRecovery.findIndex((entry) =>
        verifyHashedRecoveryCode(params.recoveryCode!, entry)
      );
      if (matchIndex === -1) {
        return failWithCount("MFA_CODE_INVALID", "Code de récupération invalide ou déjà utilisé.");
      }
      nextRecovery[matchIndex]!.used = true;
      nextRecovery[matchIndex]!.usedAtIso = new Date(nowSec * 1000).toISOString();
      method = "server_recovery";
    } else {
      const secretBase32 = decryptSecret(doc.encryptedSecret, masterKey);
      const matchedStep = verifyTotpCode(secretBase32, params.totpCode ?? "", nowSec);
      if (matchedStep === null) {
        return failWithCount("MFA_CODE_INVALID", "Code TOTP à 6 chiffres invalide.");
      }
      if (matchedStep <= doc.lastAcceptedStep) {
        return failWithCount(
          "MFA_REPLAY_DETECTED",
          "Ce code TOTP a déjà été utilisé. Attendez le code suivant."
        );
      }
      nextStep = matchedStep;
    }

    await setDoc({
      ...doc,
      lastAcceptedStep: nextStep,
      failedAttempts: 0,
      lockedUntilSec: 0,
      recoveryCodeHashes: nextRecovery,
      updatedAtIso: new Date(nowSec * 1000).toISOString(),
    });

    return {
      ok: true,
      method,
      remainingRecoveryCodes: nextRecovery.filter((r) => !r.used).length,
    };
  };

  const txOutcome =
    typeof deps.db.runTransaction === "function"
      ? await deps.db.runTransaction((tx) =>
          runChallengeTx(
            () => tx.get(docRef),
            (val) => {
              tx.set(docRef, val);
            }
          )
        )
      : await runChallengeTx(
          () => docRef.get(),
          async (val) => {
            await docRef.set(val);
          }
        );

  if (!txOutcome.ok) {
    await writeAdminAuditLog(
      {
        adminUid: params.uid,
        adminEmail: params.email,
        adminProxyjobId: params.proxyjobId,
        adminRole: params.role,
        action: txOutcome.lockedOut ? "admin.mfa_lockout" : "admin.mfa_verify_failed",
        targetType: "admin_session",
        targetId: params.uid,
        reason: txOutcome.lockedOut
          ? "Verrouillage MFA après 5 échecs consécutifs"
          : `Échec de vérification MFA (${txOutcome.code})`,
        outcome: "denied",
        ipAddress: params.ipAddress ?? null,
        errorCode: txOutcome.code,
      },
      auditDeps
    ).catch(() => undefined);
    throw new AdminSecurityError(
      txOutcome.code,
      txOutcome.lockedOut
        ? "Trop de tentatives MFA invalides. Accès MFA verrouillé pendant 15 minutes."
        : txOutcome.message,
      txOutcome.lockedOut ? 429 : 403
    );
  }

  const { method, remainingRecoveryCodes } = txOutcome;

  const session = await issueServerMfaSession(
    {
      uid: params.uid,
      claimsVersion: params.claimsVersion,
      authTimeSec: params.authTimeSec,
      method,
      nowSec,
    },
    deps
  );

  await writeAdminAuditLog(
    {
      adminUid: params.uid,
      adminEmail: params.email,
      adminProxyjobId: params.proxyjobId,
      adminRole: params.role,
      action:
        method === "server_recovery" ? "admin.mfa_recovery_used" : "admin.mfa_verify_success",
      targetType: "admin_session",
      targetId: params.uid,
      reason:
        method === "server_recovery"
          ? "Connexion MFA via code de récupération à usage unique"
          : "Validation TOTP administrateur réussie",
      outcome: "allowed",
      ipAddress: params.ipAddress ?? null,
    },
    auditDeps
  );

  return {
    mfaSessionToken: session.token,
    sessionId: session.proof.sessionId,
    method,
    verifiedAtSec: session.proof.verifiedAtSec,
    expiresAtSec: session.proof.expiresAtSec,
    remainingRecoveryCodes,
  };
}

export async function resetAdminMfaSecretDoc(
  targetUid: string,
  deps: Pick<AdminMfaDeps, "db"> = getDefaultMfaDeps()
): Promise<boolean> {
  const docRef = deps.db.collection(ADMIN_MFA_SECRETS_COLLECTION).doc(targetUid);
  const snap = await docRef.get();
  if (!snap.exists) {
    await revokeAllServerMfaSessionsForUid(targetUid, deps).catch(() => undefined);
    return false;
  }
  await docRef.delete();
  await revokeAllServerMfaSessionsForUid(targetUid, deps).catch(() => undefined);
  return true;
}
