import { NextResponse } from "next/server";
import { agentConfigured, agentModel } from "@/server/agent/client";
import { callAskAnswer, callAskRoute } from "@/server/ask/model";
import { ask, askInput } from "@/server/ask/ask";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";

/**
 * Ask Waypoint (docs/ASK-TERN.md): a plain question, answered only from the app's own lookups. Without a model key the
 * keyword router and the template answer it; with one, the model routes and words, and the server checks every word.
 */
export async function POST(request: Request) {
  const parsed = askInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Type a question of up to 300 characters." }, { status: 400 });
  const user = request.headers.has("authorization") ? await userFrom(request) : null;
  const model = agentConfigured();
  try {
    const answer = await ask(parsed.data, { db: hasDb() ? db() : null, now: currentTime(), user, route: model ? callAskRoute : null, write: model ? callAskAnswer : null, model: model ? agentModel() : null });
    return NextResponse.json(answer, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("ask failed", err);
    return NextResponse.json({ error: "Couldn't answer that. Try again." }, { status: 500 });
  }
}
