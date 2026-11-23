import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Healthcheck de production.
 *
 * IMPORTANT : la création de données de démonstration (seed) est DÉSACTIVÉE
 * en production pour éviter d'exposer des comptes à mots de passe connus.
 */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
