import { NextResponse } from "next/server";
import { z } from "zod";
import { agentConfigured, agentModel, callRecap } from "@/server/agent/client";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { deleteRecap, editRecap, recapFor, voteRecap } from "@/server/recap/make";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const noStore = { "Cache-Control": "private, no-store" };
const tripId = z.string().uuid();

async function guarded(request: Request, run: (userId: string) => Promise<Response>) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try { return await run(user.id); } catch (err) {
    console.error("recap failed", err);
    // The trip's own numbers are always on the screen; a recap that can't be had is simply not shown.
    return NextResponse.json({ recap: null });
  }
}

/** The trip's recap: the stored one, or written now if the trip has ended and none was tried (docs/VOICE-AND-RECAP.md, part 2). */
export const POST = (request: Request) => guarded(request, async (userId) => {
  const read = z.object({ trip_id: tripId }).strict().safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Which trip?" }, { status: 400 });
  const configured = agentConfigured();
  return NextResponse.json({ recap: await recapFor(db(), userId, read.data.trip_id, { call: configured ? callRecap : null, model: configured ? agentModel() : null, now: currentTime() }) }, { headers: noStore });
});

const fields = z.object({
  headline: z.string().trim().min(1).max(80), summary: z.string().trim().min(1).max(600), against_plan: z.string().trim().max(400),
  worked: z.array(z.object({ text: z.string().trim().min(1).max(200), facts_used: z.array(z.string().max(120)).max(6) }).strict()).max(3),
  did_not: z.array(z.object({ text: z.string().trim().min(1).max(200), facts_used: z.array(z.string().max(120)).max(6) }).strict()).max(2),
  next_time: z.array(z.object({ text: z.string().trim().min(1).max(200), rule_codes: z.array(z.string().max(12)).max(6) }).strict()).max(2),
}).partial().strict();

/** The angler's own words, or a thumbs up or down. The numbers under the recap can't be edited here. */
export const PATCH = (request: Request) => guarded(request, async (userId) => {
  const read = z.union([
    z.object({ trip_id: tripId, vote: z.enum(["up", "down"]) }).strict(),
    z.object({ trip_id: tripId, fields }).strict(),
  ]).safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Couldn't save that." }, { status: 400 });
  const ok = "vote" in read.data ? await voteRecap(db(), userId, read.data.trip_id, read.data.vote) : await editRecap(db(), userId, read.data.trip_id, read.data.fields);
  return ok ? NextResponse.json({ ok: true }, { headers: noStore }) : NextResponse.json({ error: "No recap to change." }, { status: 404 });
});

/** Deletes the recap's words. It is not written again. */
export const DELETE = (request: Request) => guarded(request, async (userId) => {
  const read = z.object({ trip_id: tripId }).strict().safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Which trip?" }, { status: 400 });
  return (await deleteRecap(db(), userId, read.data.trip_id)) ? NextResponse.json({ ok: true }, { headers: noStore }) : NextResponse.json({ error: "No recap to delete." }, { status: 404 });
});
