import { NextResponse } from "next/server";
import { z } from "zod";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { castVote } from "@/server/summaries/make";

export const dynamic = "force-dynamic";

const body = z.object({
  summary_id: z.string().uuid(),
  vote: z.enum(["up", "down"]),
  device_id: z.string().min(8).max(64).regex(/^[A-Za-z0-9-]+$/).optional(),
}).strict();

/** A thumbs up or down on a summary, stored with the summary's id. One per angler; a second tap changes it. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !hasDb()) return NextResponse.json({ saved: false }, { status: 400 });
  const user = request.headers.has("authorization") ? await userFrom(request).catch(() => null) : null;
  const saved = await castVote(db(), { summary_id: parsed.data.summary_id, vote: parsed.data.vote, user_id: user?.id ?? null, device_id: user ? null : parsed.data.device_id ?? null });
  return NextResponse.json({ saved }, { status: saved ? 200 : 400 });
}
