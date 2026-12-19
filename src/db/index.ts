import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __proxijobDbPool?: Pool;
};

/**
 * Crée le pool de connexions PostgreSQL.
 *
 * - SSL activé automatiquement pour les bases distantes (Supabase, cloud),
 *   désactivé en local (127.0.0.1 / localhost).
 * - Nombre de connexions limité (optimal pour l'environnement serverless de
 *   Vercel, où chaque fonction peut ouvrir un pool).
 */
function isLocalDatabaseUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

function createPool(): Pool {
  const url = databaseUrl as string;
  const isLocalHost = isLocalDatabaseUrl(url);

  return new Pool({
    connectionString: databaseUrl,
    // Limite de connexions pour le serverless (Supabase recommande un faible nombre)
    max: 10,
    // SSL vérifié par défaut pour les bases distantes (désactivable explicitement uniquement si certificat auto-signé requis)
    ssl: isLocalHost
      ? undefined
      : { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== "false" },
    // Timeout de connexion (évite les requêtes pendantes)
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
  });
}

/**
 * Singleton global du pool : réutilisé entre les invocations serverless
 * "warm" de Vercel, en développement comme en production.
 */
export const pool = globalForDb.__proxijobDbPool ?? createPool();
if (!globalForDb.__proxijobDbPool) {
  globalForDb.__proxijobDbPool = pool;
}

export const db = drizzle(pool);
