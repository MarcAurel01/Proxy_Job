export const dynamic = "force-dynamic";

/**
 * Healthcheck de production (Plan A Firebase/Firestore ou PostgreSQL).
 *
 * IMPORTANT : la création de données de démonstration (seed) est DÉSACTIVÉE
 * en production pour éviter d'exposer des comptes à mots de passe connus.
 */
export async function GET() {
  try {
    const hasFirebaseAdminCreds = Boolean(
      process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim() ||
        process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
    );
    if (hasFirebaseAdminCreds) {
      const { adminDb } = await import("@/lib/firebase-admin");
      await adminDb.collection("appConfig").doc("public").get();
      return Response.json({ ok: true, backend: "firebase" });
    }
    if (process.env.DATABASE_URL) {
      const [{ db }, { sql }] = await Promise.all([import("@/db"), import("drizzle-orm")]);
      await db.execute(sql`select 1`);
      return Response.json({ ok: true, backend: "postgresql" });
    }
    return Response.json({ ok: false, error: "Backend non configuré" }, { status: 500 });
  } catch {
    return Response.json({ ok: false, error: "Service indisponible" }, { status: 500 });
  }
}
