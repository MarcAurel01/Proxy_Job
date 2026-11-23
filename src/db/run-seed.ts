/**
 * Script de peuplement de la base de données (DÉVELOPPEMENT UNIQUEMENT).
 *
 * Crée des comptes de démonstration (mots de passe connus) : NE PAS exécuter
 * en production.
 *
 * Utilisation :
 *   npx tsx src/db/run-seed.ts
 *
 * (tsx est une dépendance de développement : npm i -D tsx)
 */
import { ensureSeed } from "@/db/seed";

async function main() {
  console.log("🌱 Peuplement de la base de données (mode développement)…");
  await ensureSeed();
  console.log("✅ Terminé.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Erreur :", err);
  process.exit(1);
});
