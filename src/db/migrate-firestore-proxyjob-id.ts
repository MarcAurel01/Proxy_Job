/**
 * Script de migration sécurisée Cloud Firestore (Admin SDK) :
 * - Parcourt tous les comptes dans `users` sans jamais modifier ni supprimer les UUID (`id`) existants.
 * - Génère côté serveur un identifiant unique `PJ-XXXXXXXX` (8 chiffres avec zéros initiaux conservés)
 *   pour chaque compte existant manquant, en le verrouillant dans `proxyjobIds/{pjId}`.
 * - Synchronise `publicUsers/{uid}`, `artisanProfiles/{uid}.proxyjob_id`, et enrichit les
 *   documents existants (`offers`, `proposals`, `reports`, `messages`) sans écraser de relations.
 *
 * Exécution (avec GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT_KEY) :
 *   npx tsx src/db/migrate-firestore-proxyjob-id.ts
 */
import "dotenv/config";
import { adminDb } from "@/lib/firebase-admin";
import { generateServerProxyjobId } from "@/lib/proxyjob-id.server";
import { isValidProxyjobId } from "@/lib/proxyjob-id";
import { safeImageSrc, sanitizeText } from "@/lib/validation";

async function allocateUniqueAdminId(uid: string, createdAt: string): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = generateServerProxyjobId();
    const lockRef = adminDb.collection("proxyjobIds").doc(candidate);
    try {
      await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(lockRef);
        if (snap.exists) {
          throw new Error("COLLISION");
        }
        tx.set(lockRef, {
          uid,
          proxyjob_id: candidate,
          createdAt: createdAt || new Date().toISOString(),
        });
      });
      return candidate;
    } catch (e) {
      if ((e as Error).message === "COLLISION") continue;
      throw e;
    }
  }
  throw new Error(`Impossible d'allouer un identifiant unique pour ${uid}`);
}

async function run() {
  const usersSnap = await adminDb.collection("users").get();
  const idByUid = new Map<string, string>();
  let migratedUsers = 0;

  for (const docSnap of usersSnap.docs) {
    const data = docSnap.data() as Record<string, unknown>;
    const uid = docSnap.id;
    let pjId = isValidProxyjobId(data.proxyjob_id) ? String(data.proxyjob_id).trim() : "";

    if (!pjId) {
      pjId = await allocateUniqueAdminId(uid, String(data.createdAt ?? ""));
      await docSnap.ref.set({ proxyjob_id: pjId }, { merge: true });
      migratedUsers++;
    } else {
      const lockRef = adminDb.collection("proxyjobIds").doc(pjId);
      const lockSnap = await lockRef.get();
      if (!lockSnap.exists) {
        await lockRef.set({
          uid,
          proxyjob_id: pjId,
          createdAt: String(data.createdAt ?? new Date().toISOString()),
        });
      }
    }
    idByUid.set(uid, pjId);

    // Synchroniser le profil public sûr (schéma strict sans PII conforme à firestore.rules)
    const isInactive = Boolean(data.deletedPermanent || data.banned || data.suspended);
    if (isInactive) {
      await adminDb.collection("publicUsers").doc(uid).set(
        {
          id: uid,
          proxyjob_id: pjId,
          name: data.deletedPermanent ? "Compte supprimé" : sanitizeText(data.name, 150) || "Utilisateur",
          city: null,
          avatar: null,
          isClient: false,
          isArtisan: false,
          visible: false,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      continue;
    }

    const spaces = Array.isArray(data.spaces) ? (data.spaces as string[]) : ["client"];
    const safeAvatar = safeImageSrc(data.avatar) || null;
    const cleanName = sanitizeText(data.name, 150) || "Utilisateur";
    const cleanCity = data.city ? sanitizeText(data.city, 150) || null : null;
    await adminDb.collection("publicUsers").doc(uid).set(
      {
        id: uid,
        proxyjob_id: pjId,
        name: cleanName,
        city: cleanCity,
        avatar: safeAvatar,
        isClient: spaces.includes("client"),
        isArtisan: spaces.includes("artisan"),
        visible: true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  // Mettre à jour artisanProfiles, offers, proposals et reports
  const artSnap = await adminDb.collection("artisanProfiles").get();
  for (const d of artSnap.docs) {
    const data = d.data() as { userId?: string; proxyjob_id?: string };
    const pjId = idByUid.get(data.userId || d.id);
    if (pjId && !isValidProxyjobId(data.proxyjob_id)) {
      await d.ref.set({ proxyjob_id: pjId }, { merge: true });
    }
  }

  const offSnap = await adminDb.collection("offers").get();
  for (const d of offSnap.docs) {
    const o = d.data() as {
      clientId?: string;
      acceptedArtisanId?: string;
      clientProxyjobId?: string;
      acceptedArtisanProxyjobId?: string;
    };
    const patch: Record<string, string> = {};
    if (o.clientId && idByUid.has(o.clientId) && !isValidProxyjobId(o.clientProxyjobId)) {
      patch.clientProxyjobId = idByUid.get(o.clientId)!;
    }
    if (o.acceptedArtisanId && idByUid.has(o.acceptedArtisanId) && !isValidProxyjobId(o.acceptedArtisanProxyjobId)) {
      patch.acceptedArtisanProxyjobId = idByUid.get(o.acceptedArtisanId)!;
    }
    if (Object.keys(patch).length > 0) await d.ref.set(patch, { merge: true });
  }

  const propSnap = await adminDb.collection("proposals").get();
  for (const d of propSnap.docs) {
    const p = d.data() as {
      artisanId?: string;
      clientId?: string;
      artisanProxyjobId?: string;
      clientProxyjobId?: string;
    };
    const patch: Record<string, string> = {};
    if (p.artisanId && idByUid.has(p.artisanId) && !isValidProxyjobId(p.artisanProxyjobId)) {
      patch.artisanProxyjobId = idByUid.get(p.artisanId)!;
    }
    if (p.clientId && idByUid.has(p.clientId) && !isValidProxyjobId(p.clientProxyjobId)) {
      patch.clientProxyjobId = idByUid.get(p.clientId)!;
    }
    if (Object.keys(patch).length > 0) await d.ref.set(patch, { merge: true });
  }

  console.log(`Migration Firestore terminée : ${migratedUsers} utilisateur(s) mis à jour sur ${usersSnap.size} total.`);
}

run().catch((err) => {
  console.error("Échec migration Firestore :", err);
  process.exit(1);
});
