import { NextResponse } from "next/server";
import { analyzeCase } from "@/lib/workflow";
import type { Message } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("message" in body)) {
      return NextResponse.json({ error: "A message is required." }, { status: 400 });
    }

    const { message, history } = body as { message: unknown; history?: unknown };
    if (typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ error: "Enter a non-empty message." }, { status: 400 });
    }

    const safeHistory: Message[] = Array.isArray(history)
      ? history.filter(
          (item): item is Message =>
            !!item &&
            typeof item === "object" &&
            "role" in item &&
            "content" in item &&
            ((item as Message).role === "assistant" || (item as Message).role === "user") &&
            typeof (item as Message).content === "string",
        )
      : [];

    return NextResponse.json(analyzeCase(message.trim(), safeHistory));
  } catch {
    return NextResponse.json({ error: "Could not process this case." }, { status: 400 });
  }
}
