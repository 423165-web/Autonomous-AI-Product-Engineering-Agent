import { NextResponse } from "next/server";
import { getCase } from "@/lib/case-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  const { caseId } = await context.params;
  const record = await getCase(caseId);
  if (!record) return NextResponse.json({ error: "Saved case not found." }, { status: 404 });
  return NextResponse.json(record);
}
