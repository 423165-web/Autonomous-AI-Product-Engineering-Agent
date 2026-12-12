import { readFile } from "node:fs/promises";
import { loadEnvConfig } from "@next/env";
import pg from "pg";

loadEnvConfig(process.cwd());
const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  console.error("DATABASE_URL is missing. Add it to frontend/.env.local first.");
  process.exit(1);
}

const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5000 });
try {
  await pool.query(schema);
  console.log("PostgreSQL schema is ready.");
} catch (error) {
  console.error("Could not initialize the database schema.", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
