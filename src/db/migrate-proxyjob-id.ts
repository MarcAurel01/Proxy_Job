/**
 * Script de migration sécurisée PostgreSQL :
 * 1. Ajoute la colonne `proxyjob_id` (nullable temporairement), `role` sur `users`
 *    et `reporter_proxyjob_id` / `reported_proxyjob_id` sur `reports` sans toucher aux UUID.
 * 2. Attribue un identifiant unique `PJ-XXXXXXXX` (8 chiffres, zéros initiaux préservés)
 *    à chaque compte existant dépourvu d'identifiant.
 * 3. Pose la contrainte NOT NULL et l'index UNIQUE sur `users(proxyjob_id)`.
 *
 * Exécution : `npx tsx src/db/migrate-proxyjob-id.ts`
 */
import "dotenv/config";
import { db, pool } from "./index";
import { backfillMissingPostgresProxyjobIds } from "@/lib/proxyjob-id.server";
import { sql } from "drizzle-orm";

async function run() {
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS proxyjob_id text;`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member';`);
  await db.execute(sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS reporter_proxyjob_id text NOT NULL DEFAULT '';`);
  await db.execute(sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS reported_proxyjob_id text NOT NULL DEFAULT '';`);

  await db.execute(
    sql`CREATE UNIQUE INDEX IF NOT EXISTS users_proxyjob_id_unique ON users (proxyjob_id) WHERE proxyjob_id IS NOT NULL AND proxyjob_id <> '';`
  );

  const { updated } = await backfillMissingPostgresProxyjobIds();
  await db.execute(sql`ALTER TABLE users ALTER COLUMN proxyjob_id SET NOT NULL;`);

  console.log(`Migration PostgreSQL terminée : ${updated} compte(s) existant(s) doté(s) d'un proxyjob_id unique.`);
}

run()
  .catch((err) => {
    console.error("Échec migration PostgreSQL :", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
