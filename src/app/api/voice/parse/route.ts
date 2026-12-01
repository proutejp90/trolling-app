import { NextResponse } from "next/server";
import { agentConfigured, agentModel, callVoice } from "@/server/agent/client";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { parseByModel, voiceInput } from "@/server/voice/model";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * A spoken sentence the phone could not place, read by the model and checked (docs/VOICE-AND-RECAP.md). Signed-in
 * anglers only, for their own trip. On any failure the words come back to be kept as a note: nothing said is lost.
 */
export async function POST(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const parsed = voiceInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Couldn't read that." }, { status: 400 });
  try {
    const configured = agentConfigured();
    return NextResponse.json(await parseByModel(parsed.data, { db: db(), userId: user.id, now: currentTime(), call: configured ? callVoice : null, model: configured ? agentModel() : null }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof Error && err.message === "unknown trip") return NextResponse.json({ error: "That trip isn't yours." }, { status: 404 });
    console.error("voice parse failed", err);
    return NextResponse.json({ actions: [], unsure: [], rest: parsed.data.text, parser: "model" });
  }
}
