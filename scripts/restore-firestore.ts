/**
 * Restauration et vérification d'intégrité de sauvegarde Firestore (chiffrée AES-256-GCM ou --plain sur émulateur).
 * Par sécurité, cible l'émulateur Firestore (`FIRESTORE_EMULATOR_HOST`) par défaut.
 * Toute restauration en production exige `--allow-prod --confirm=RESTORE_FIRESTORE`.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createDecipheriv, timingSafeEqual } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "../src/lib/firebase-admin";
import {
  computeBackupIntegrity,
  deriveBackupKey,
  type BackupDocumentRecord,
  type BackupPayload,
} from "./backup-firestore";

function getArg(prefix: string): string | null {
  const found = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

function deserializeFirestoreValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (Array.isArray(val)) return val.map((item) => deserializeFirestoreValue(item));
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (obj.__type === "Timestamp" && typeof obj.seconds === "number") {
      return new Timestamp(obj.seconds, typeof obj.nanoseconds === "number" ? obj.nanoseconds : 0);
    }
    if (obj.__type === "Date" && typeof obj.iso === "string") {
      return new Date(obj.iso);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = deserializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function decryptPayload(raw: Record<string, unknown>, encryptionKey: string, hmacKey?: string): BackupPayload {
  if (raw.encrypted === false && raw.payload && typeof raw.payload === "object") {
    const canonical = JSON.stringify(raw.payload);
    const integ = raw.integrity as { algorithm?: string; digest?: string } | undefined;
    if (integ?.digest) {
      const check = computeBackupIntegrity(canonical, integ.algorithm === "hmac-sha256" ? hmacKey : undefined);
      if (check.digest !== integ.digest) {
        throw new Error("Signature d'intégrité invalide pour la sauvegarde en clair.");
      }
    }
    return raw.payload as BackupPayload;
  }

  if (!encryptionKey || encryptionKey.length < 16) {
    throw new Error("BACKUP_ENCRYPTION_KEY ou --key requis pour déchiffrer la sauvegarde.");
  }

  const key = deriveBackupKey(encryptionKey);
  const iv = Buffer.from(String(raw.ivB64 ?? ""), "base64");
  const authTag = Buffer.from(String(raw.authTagB64 ?? ""), "base64");
  const ciphertext = Buffer.from(String(raw.ciphertextB64 ?? ""), "base64");

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const canonical = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");

  const expectedDigest = String(raw.integrityDigest ?? "");
  const algo = raw.integrityAlgorithm === "hmac-sha256" ? "hmac-sha256" : "sha256";
  if (expectedDigest) {
    const computed = computeBackupIntegrity(canonical, algo === "hmac-sha256" ? hmacKey : undefined);
    const a = Buffer.from(computed.digest, "hex");
    const b = Buffer.from(expectedDigest, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new Error("Échec de vérification d'intégrité cryptographique de la sauvegarde.");
    }
  }

  return JSON.parse(canonical) as BackupPayload;
}

async function run() {
  const inArg = getArg("--in=");
  if (!inArg) {
    throw new Error('Paramètre requis : --in="C:/chemin/backup.enc.json"');
  }
  const inPath = path.resolve(inArg);
  const raw = JSON.parse(fs.readFileSync(inPath, "utf8")) as Record<string, unknown>;

  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST?.trim());
  const allowProd = process.argv.includes("--allow-prod");
  const confirm = getArg("--confirm=");

  if (!isEmulator && (!allowProd || confirm !== "RESTORE_FIRESTORE")) {
    throw new Error(
      "Protection production : définissez FIRESTORE_EMULATOR_HOST pour tester sur émulateur, ou passez --allow-prod --confirm=RESTORE_FIRESTORE."
    );
  }

  const encryptionKey =
    getArg("--key=")?.trim() ||
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.ADMIN_MFA_ENCRYPTION_KEY?.trim() ||
    "";
  const hmacKey =
    process.env.BACKUP_HMAC_KEY?.trim() || process.env.ADMIN_AUDIT_HMAC_KEY?.trim() || "";

  const payload = decryptPayload(raw, encryptionKey, hmacKey);
  if (payload.format !== "proxyjob-backup-v1") {
    throw new Error("Format de sauvegarde non reconnu.");
  }

  const restoredCounts: Record<string, number> = {};
  for (const [colName, docs] of Object.entries(payload.collections)) {
    const list = docs as BackupDocumentRecord[];
    let count = 0;
    const batchSize = 350;
    for (let i = 0; i < list.length; i += batchSize) {
      const batch = adminDb.batch();
      const slice = list.slice(i, i + batchSize);
      for (const docRec of slice) {
        const ref = adminDb.collection(colName).doc(docRec.id);
        batch.set(ref, deserializeFirestoreValue(docRec.data) as Record<string, unknown>);
        count++;
        if (docRec.subcollections) {
          for (const [subName, subDocs] of Object.entries(docRec.subcollections)) {
            for (const subDoc of subDocs) {
              batch.set(
                ref.collection(subName).doc(subDoc.id),
                deserializeFirestoreValue(subDoc.data) as Record<string, unknown>
              );
            }
          }
        }
      }
      await batch.commit();
    }
    restoredCounts[colName] = count;
  }

  // Vérification post-restauration des comptes, portefeuilles et journaux d'audit
  const verifyCounts: Record<string, number> = {};
  for (const [colName, expectedCount] of Object.entries(payload.counts)) {
    const snap = await adminDb.collection(colName).get();
    verifyCounts[colName] = snap.size;
    if (snap.size < expectedCount) {
      throw new Error(
        `Incohérence post-restauration sur ${colName} : attendu >= ${expectedCount}, lu ${snap.size}`
      );
    }
  }

  const walletsSnap = await adminDb.collection("creditWallets").get();
  const txSnap = await adminDb.collection("financialTransactions").get();
  const txSumByUser = new Map<string, number>();
  for (const t of txSnap.docs) {
    const d = t.data() as { targetUid?: string; creditsDelta?: number };
    if (d.targetUid && typeof d.creditsDelta === "number") {
      txSumByUser.set(d.targetUid, (txSumByUser.get(d.targetUid) ?? 0) + d.creditsDelta);
    }
  }
  const walletMismatches: string[] = [];
  for (const w of walletsSnap.docs) {
    const bal = Number((w.data() as { balance?: number }).balance ?? 0);
    const txSum = txSumByUser.get(w.id) ?? 0;
    if (bal !== txSum) walletMismatches.push(`${w.id}:${bal}!=${txSum}`);
  }

  console.log(
    JSON.stringify({
      ok: true,
      target: isEmulator ? `emulator:${process.env.FIRESTORE_EMULATOR_HOST}` : "production",
      restoredCounts,
      verifyCounts,
      walletMismatches,
    })
  );
  process.exit(0);
}

run().catch((err) => {
  console.error("Échec restauration Firestore :", err instanceof Error ? err.message : err);
  process.exit(1);
});
