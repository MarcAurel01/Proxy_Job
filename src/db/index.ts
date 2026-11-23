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
function createPool(): Pool {
  const url = databaseUrl as string;
  const isLocalHost =
    url.includes("127.0.0.1") ||
    url.includes("localhost") ||
    url.includes("0.0.0.0");

  return new Pool({
    connectionString: databaseUrl,
    // Limite de connexions pour le serverless (Supabase recommande un faible nombre)
    max: 10,
    // SSL requis par Supabase et les hébergeurs cloud
    ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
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
