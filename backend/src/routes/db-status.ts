import type { Request, Response } from "express";
import { checkDatabaseConnection, databaseConfigured } from "@/lib/db/pool";

export async function getDatabaseStatus(_request: Request, response: Response): Promise<void> {
  if (!databaseConfigured()) {
    response.json({ mode: "local", configured: false, connected: false });
    return;
  }

  try {
    await checkDatabaseConnection();
    response.json({ mode: "postgres", configured: true, connected: true });
  } catch (error) {
    console.error("PostgreSQL health check failed", error);
    response.status(503).json({ mode: "postgres", configured: true, connected: false });
  }
}
