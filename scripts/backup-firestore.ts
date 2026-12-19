/**
 * Sauvegarde complète et chiffrée (AES-256-GCM + intégrité SHA-256/HMAC) de Firestore et RTDB.
 * Exécution :
 *   node ./node_modules/tsx/dist/cli.mjs scripts/backup-firestore.ts --out="C:/path/hors-repo/backup.enc.json"
 *   (utilisez --plain uniquement pour un export de test local sur émulateur)
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb, adminRtdb } from "../src/lib/firebase-admin";

export const BACKUP_COLLECTIONS = [
  "users",
  "publicUsers",
  "artisanProfiles",
  "proxyjobIds",
  "offers",
  "proposals",
  "portfolioItems",
  "reviews",
  "favorites",
  "messages",
  "notifications",
  "reports",
  "adminRegistry",
  "adminAuditLogs",
  "adminMfaSecrets",
  "adminMfaSessions",
  "creditWallets",
  "financialTransactions",
  "boostOrders",
  "payoutRequests",
  "appConfig",
  "appConfigPrivate",
  "appConfigHistory",
] as const;

const ARTISAN_SUBCOLLECTIONS = ["viewerLocks", "completedOffers"] as const;

type SerializedValue =
  | null
  | boolean
  | number
  | string
  | SerializedValue[]
  | { [k: string]: SerializedValue };

export function serializeFirestoreValue(val: unknown): SerializedValue {
  if (val === null || val === undefined) return null;
  if (typeof val === "boolean" || typeof val === "number" || typeof val === "string") {
    return val;
  }
  if (val instanceof Timestamp) {
    return {
      __type: "Timestamp",
      seconds: val.seconds,
      nanoseconds: val.nanoseconds,
    };
  }
  if (val instanceof Date) {
    return {
      __type: "Date",
      iso: val.toISOString(),
    };
  }
  if (Array.isArray(val)) {
    return val.map((item) => serializeFirestoreValue(item));
  }
  if (typeof val === "object") {
    const out: { [k: string]: SerializedValue } = {};
    const keys = Object.keys(val as Record<string, unknown>).sort();
    for (const k of keys) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return String(val);
}

export interface BackupDocumentRecord {
  id: string;
  data: { [k: string]: SerializedValue };
  subcollections?: Record<string, BackupDocumentRecord[]>;
}

export interface BackupPayload {
  format: "proxyjob-backup-v1";
  createdAtIso: string;
  projectId: string;
  isEmulator: boolean;
  collections: Record<string, BackupDocumentRecord[]>;
  rtdb: Record<string, unknown>;
  counts: Record<string, number>;
}

function getArg(prefix: string): string | null {
  const found = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function isInsideRepo(filePath: string): boolean {
  const resolved = path.resolve(filePath).toLowerCase();
  const repoRoot = path.resolve(process.cwd()).toLowerCase();
  return resolved === repoRoot || resolved.startsWith(repoRoot + path.sep);
}

export function deriveBackupKey(secret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from("proxyjob-backup-aes-gcm-salt-v1", "utf8"),
      Buffer.from("proxyjob-backup-master-key", "utf8"),
      32
    )
  );
}

export function computeBackupIntegrity(canonicalPayload: string, hmacKey?: string | null): {
  algorithm: "hmac-sha256" | "sha256";
  digest: string;
} {
  const cleaned = hmacKey?.trim();
  if (cleaned) {
    return {
      algorithm: "hmac-sha256",
      digest: createHmac("sha256", cleaned).update(canonicalPayload).digest("hex"),
    };
  }
  return {
    algorithm: "sha256",
    digest: createHash("sha256").update(canonicalPayload).digest("hex"),
  };
}

export function encryptBackupPayload(payload: BackupPayload, encryptionSecret: string, hmacKey?: string | null) {
  const canonical = JSON.stringify(payload);
  const integrity = computeBackupIntegrity(canonical, hmacKey);
  const iv = randomBytes(12);
  const key = deriveBackupKey(encryptionSecret);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(canonical, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    envelopeVersion: 1,
    encrypted: true,
    cipher: "aes-256-gcm",
    ivB64: iv.toString("base64"),
    authTagB64: authTag.toString("base64"),
    ciphertextB64: encrypted.toString("base64"),
    integrityAlgorithm: integrity.algorithm,
    integrityDigest: integrity.digest,
    createdAtIso: payload.createdAtIso,
    counts: payload.counts,
  };
}

async function run() {
  const outArg = getArg("--out=");
  const allowPlain = process.argv.includes("--plain");
  const allowInsideRepo = process.argv.includes("--allow-in-repo");
  const encryptionKey =
    getArg("--key=")?.trim() ||
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.ADMIN_MFA_ENCRYPTION_KEY?.trim() ||
    "";
  const hmacKey =
    process.env.BACKUP_HMAC_KEY?.trim() || process.env.ADMIN_AUDIT_HMAC_KEY?.trim() || "";

  if (!outArg) {
    throw new Error('Paramètre requis : --out="C:/chemin/hors-depot/backup.enc.json"');
  }
  const outPath = path.resolve(outArg);
  if (isInsideRepo(outPath) && !allowInsideRepo) {
    throw new Error(
      "Refus de sécurité : la sauvegarde ne doit jamais être écrite à l'intérieur du dépôt Git."
    );
  }
  if (!allowPlain && encryptionKey.length < 16) {
    throw new Error(
      "Clé de chiffrement manquante (BACKUP_ENCRYPTION_KEY ou --key >= 16 caractères). Utilisez --plain uniquement pour l'émulateur."
    );
  }

  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST?.trim());
  const collections: Record<string, BackupDocumentRecord[]> = {};
  const counts: Record<string, number> = {};

  for (const colName of BACKUP_COLLECTIONS) {
    const snap = await adminDb.collection(colName).get();
    const docs: BackupDocumentRecord[] = [];
    for (const d of snap.docs) {
      const record: BackupDocumentRecord = {
        id: d.id,
        data: serializeFirestoreValue(d.data()) as { [k: string]: SerializedValue },
      };
      if (colName === "artisanProfiles") {
        const subMap: Record<string, BackupDocumentRecord[]> = {};
        for (const subCol of ARTISAN_SUBCOLLECTIONS) {
          const subSnap = await d.ref.collection(subCol).get();
          if (!subSnap.empty) {
            subMap[subCol] = subSnap.docs.map((sd) => ({
              id: sd.id,
              data: serializeFirestoreValue(sd.data()) as { [k: string]: SerializedValue },
            }));
          }
        }
        if (Object.keys(subMap).length > 0) {
          record.subcollections = subMap;
        }
      }
      docs.push(record);
    }
    collections[colName] = docs;
    counts[colName] = docs.length;
  }

  let rtdb: Record<string, unknown> = {};
  if (!isEmulator) {
    try {
      const rtdbSnap = await Promise.race([
        adminRtdb.ref("presence").once("value"),
        new Promise<null>((_, rej) => setTimeout(() => rej(new Error("RTDB timeout")), 8000)),
      ]);
      if (rtdbSnap) {
        rtdb = { presence: rtdbSnap.val() ?? {} };
      }
    } catch {
      rtdb = {};
    }
  }

  const payload: BackupPayload = {
    format: "proxyjob-backup-v1",
    createdAtIso: new Date().toISOString(),
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "proxyjob-2137d",
    isEmulator,
    collections,
    rtdb,
    counts,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (allowPlain) {
    const canonical = JSON.stringify(payload);
    const integrity = computeBackupIntegrity(canonical, hmacKey);
    fs.writeFileSync(
      outPath,
      JSON.stringify({ envelopeVersion: 1, encrypted: false, integrity, payload }, null, 2),
      "utf8"
    );
  } else {
    const envelope = encryptBackupPayload(payload, encryptionKey, hmacKey);
    fs.writeFileSync(outPath, JSON.stringify(envelope, null, 2), "utf8");
  }

  const totalDocs = Object.values(counts).reduce((sum, n) => sum + n, 0);
  console.log(
    JSON.stringify({
      ok: true,
      outPath,
      encrypted: !allowPlain,
      isEmulator,
      totalDocs,
      counts,
    })
  );
  process.exit(0);
}

const isCli = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/backup-firestore.ts");
if (isCli) {
  run().catch((err) => {
    console.error("Échec sauvegarde Firestore :", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
