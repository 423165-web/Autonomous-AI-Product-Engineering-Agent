import { Pool } from "pg";

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

type GlobalWithPool = typeof globalThis & { __resolveAiPostgresPool?: Pool };
const globalWithPool = globalThis as GlobalWithPool;

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  if (!globalWithPool.__resolveAiPostgresPool) {
    globalWithPool.__resolveAiPostgresPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    globalWithPool.__resolveAiPostgresPool.on("error", (error) => {
      console.error("Unexpected idle PostgreSQL connection error", error);
    });
  }
  return globalWithPool.__resolveAiPostgresPool;
}

export async function checkDatabaseConnection(): Promise<void> {
  await getPool().query("SELECT 1");
}
