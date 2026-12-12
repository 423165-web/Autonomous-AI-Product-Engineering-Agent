import dotenv from "dotenv";
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(scriptDirectory, "..");
dotenv.config({ path: path.join(backendDirectory, ".env.local") });

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  console.error("DATABASE_URL is missing. Add it to backend/.env.local first.");
  process.exit(1);
}

const schema = await readFile(path.resolve(backendDirectory, "../database/schema.sql"), "utf8");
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
