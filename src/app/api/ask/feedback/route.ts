import { NextResponse } from "next/server";
import { z } from "zod";
import { askFeedback } from "@/server/ask/ask";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";

export const dynamic = "force-dynamic";
const body = z.object({ id: z.string().uuid(), feedback: z.enum(["up", "down"]).nullable(), device_id: z.string().min(8).max(80).nullish() }).strict();

/** Thumbs up or down on an answer, stored for review. Only on the angler's own answers. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Up or down." }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const user = request.headers.has("authorization") ? await userFrom(request) : null;
  const ok = await askFeedback(db(), { id: parsed.data.id, feedback: parsed.data.feedback, user_id: user?.id ?? null, device_id: user ? null : parsed.data.device_id ?? null });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found." }, { status: 404 });
}
