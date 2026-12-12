import { NextResponse } from "next/server";
import { getAuthorizedToolCatalog } from "@/lib/ai/tools";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getAuthorizedToolCatalog());
}
