import { randomInt } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import { eq, isNull, or } from "drizzle-orm";
import type { User, users } from "@/db/schema";
import { formatProxyjobId, isValidProxyjobId } from "./proxyjob-id";

/**
 * Génère côté serveur uniquement un identifiant numérique unique à 8 chiffres (`PJ-XXXXXXXX`)
 * via le CSPRNG Node (`crypto.randomInt`) en garantissant la conservation des zéros initiaux.
 */
export function generateServerProxyjobId(): string {
  return formatProxyjobId(randomInt(0, 100_000_000));
}

function isUniqueConstraintError(err: unknown, column = "proxyjob_id"): boolean {
  if (!err || typeof err !== "object") return false;
  const pgErr = err as { code?: string; constraint?: string; detail?: string; cause?: unknown };
  if (pgErr.code === "23505") {
    const meta = `${pgErr.constraint ?? ""} ${pgErr.detail ?? ""}`.toLowerCase();
    return meta.includes(column) || !pgErr.constraint;
  }
  return isUniqueConstraintError(pgErr.cause, column);
}

/**
 * Alloue côté serveur uniquement (via transaction Firestore Admin SDK) un identifiant
 * unique `PJ-XXXXXXXX` dans `proxyjobIds/{pjId}`, puis le verrouille de manière immuable
 * sur `users/{uid}`, `publicUsers/{uid}` et `artisanProfiles/{uid}`.
 */
export async function ensureFirestoreProxyjobIdServer(
  uid: string,
  db: Firestore,
  options: { createdAtIso?: string } = {}
): Promise<string> {
  const cleanUid = uid.trim();
  if (!cleanUid) {
    throw new Error("UID requis pour allouer un identifiant ProxyJob.");
  }

  const userRef = db.collection("users").doc(cleanUid);
  const userSnap = await userRef.get();
  const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : undefined;
  const existing =
    userData && isValidProxyjobId(userData.proxyjob_id)
      ? String(userData.proxyjob_id).trim()
      : userData && isValidProxyjobId(userData.proxyjobId)
        ? String(userData.proxyjobId).trim()
        : "";

  const nowIso = options.createdAtIso || String(userData?.createdAt ?? "") || new Date().toISOString();

  const pubRef = db.collection("publicUsers").doc(cleanUid);
  const artRef = db.collection("artisanProfiles").doc(cleanUid);

  if (existing) {
    const lockRef = db.collection("proxyjobIds").doc(existing);
    const [lockSnap, pubSnap, artSnap] = await Promise.all([
      lockRef.get(),
      pubRef.get(),
      artRef.get(),
    ]);
    const repairs: Promise<unknown>[] = [];
    if (!lockSnap.exists) {
      repairs.push(
        lockRef.set({
          uid: cleanUid,
          proxyjob_id: existing,
          createdAt: nowIso,
        })
      );
    }
    if (pubSnap.exists && (pubSnap.data() as Record<string, unknown> | undefined)?.proxyjob_id !== existing) {
      repairs.push(pubRef.set({ proxyjob_id: existing }, { merge: true }));
    }
    if (artSnap.exists && (artSnap.data() as Record<string, unknown> | undefined)?.proxyjob_id !== existing) {
      repairs.push(artRef.set({ proxyjob_id: existing }, { merge: true }));
    }
    if (repairs.length > 0) {
      await Promise.all(repairs);
    }
    return existing;
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = generateServerProxyjobId();
    const lockRef = db.collection("proxyjobIds").doc(candidate);
    try {
      const assigned = await db.runTransaction(async (tx) => {
        const [uSnap, lSnap, pSnap, aSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(lockRef),
          tx.get(pubRef),
          tx.get(artRef),
        ]);

        const currentData = uSnap.exists ? (uSnap.data() as Record<string, unknown>) : undefined;
        const already =
          currentData && isValidProxyjobId(currentData.proxyjob_id)
            ? String(currentData.proxyjob_id).trim()
            : currentData && isValidProxyjobId(currentData.proxyjobId)
              ? String(currentData.proxyjobId).trim()
              : "";
        if (already) {
          return already;
        }

        if (lSnap.exists) {
          throw new Error("PROXYJOB_ID_COLLISION");
        }

        tx.set(lockRef, {
          uid: cleanUid,
          proxyjob_id: candidate,
          createdAt: nowIso,
        });

        if (uSnap.exists) {
          tx.set(userRef, { proxyjob_id: candidate }, { merge: true });
        }
        if (pSnap.exists) {
          tx.set(pubRef, { proxyjob_id: candidate }, { merge: true });
        }
        if (aSnap.exists) {
          tx.set(artRef, { proxyjob_id: candidate }, { merge: true });
        }
        return candidate;
      });
      return assigned;
    } catch (err) {
      if ((err as Error).message === "PROXYJOB_ID_COLLISION" && attempt < 24) {
        continue;
      }
      throw err;
    }
  }

  throw new Error("Impossible d'attribuer un identifiant ProxyJob unique côté serveur.");
}

async function getPostgresDb() {
  const mod = await import("@/db");
  return { db: mod.db, users: (await import("@/db/schema")).users };
}

/**
 * Insère un nouvel utilisateur PostgreSQL avec génération serveur atomique de `proxyjob_id`
 * et nouvelle tentative automatique en cas de collision d'unicité.
 */
export async function insertUserWithUniqueProxyjobId(
  values: Omit<typeof users.$inferInsert, "id" | "proxyjobId"> & { id?: string },
  maxAttempts = 25
): Promise<User> {
  const { db, users } = await getPostgresDb();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = generateServerProxyjobId();
    try {
      const [created] = await db
        .insert(users)
        .values({ ...(values as typeof users.$inferInsert), proxyjobId: candidate })
        .returning();
      return created;
    } catch (err) {
      if (isUniqueConstraintError(err, "proxyjob_id") && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("Impossible d'attribuer un identifiant ProxyJob unique après plusieurs tentatives.");
}

/**
 * Attribue de manière idempotente un identifiant `PJ-XXXXXXXX` unique à chaque
 * utilisateur PostgreSQL existant qui n'en possède pas encore, sans modifier UUID ni relations.
 */
export async function backfillMissingPostgresProxyjobIds(): Promise<{ updated: number }> {
  const { db, users } = await getPostgresDb();
  const missing = await db
    .select({ id: users.id })
    .from(users)
    .where(or(isNull(users.proxyjobId), eq(users.proxyjobId, "")));

  let updated = 0;
  for (const row of missing) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = generateServerProxyjobId();
      try {
        await db.update(users).set({ proxyjobId: candidate }).where(eq(users.id, row.id));
        updated++;
        break;
      } catch (err) {
        if (isUniqueConstraintError(err, "proxyjob_id") && attempt < 24) continue;
        throw err;
      }
    }
  }
  return { updated };
}

/**
 * Récupère ou attribue un identifiant ProxyJob unique côté serveur PostgreSQL pour un compte existant.
 */
export async function ensureUserProxyjobId(userId: string): Promise<string> {
  const { db, users } = await getPostgresDb();
  const [existing] = await db
    .select({ proxyjobId: users.proxyjobId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (existing?.proxyjobId && isValidProxyjobId(existing.proxyjobId)) {
    return existing.proxyjobId;
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = generateServerProxyjobId();
    try {
      await db.update(users).set({ proxyjobId: candidate }).where(eq(users.id, userId));
      return candidate;
    } catch (err) {
      if (isUniqueConstraintError(err, "proxyjob_id") && attempt < 24) continue;
      throw err;
    }
  }
  throw new Error("Échec d'attribution d'identifiant ProxyJob unique.");
}
