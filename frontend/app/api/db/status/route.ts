import { NextResponse } from "next/server";
import { checkDatabaseConnection, databaseConfigured } from "@/lib/db/pool";

export const runtime = "nodejs";

export async function GET() {
  if (!databaseConfigured()) {
    return NextResponse.json({ mode: "local", configured: false, connected: false });
  }
  try {
    await checkDatabaseConnection();
    return NextResponse.json({ mode: "postgres", configured: true, connected: true });
  } catch (error) {
    console.error("PostgreSQL health check failed", error);
    return NextResponse.json({ mode: "postgres", configured: true, connected: false }, { status: 503 });
  }
}
