import { NextResponse } from "next/server";
import { z } from "zod";
import { readChoices, saveSharedReports } from "@/server/account";
import { userFrom } from "@/server/auth";
import { deleteShares, shareCount } from "@/server/catches";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The "Share my catches" switch and how many catches the angler has shared (docs/PORT-MAP-REPORTS.md, 5.3). */
async function state(userId: string) {
  const choices = await readChoices(db(), userId);
  return { on: choices.shared_reports === "yes", shared: await shareCount(db(), userId) };
}

async function guarded(request: Request, run: (userId: string) => Promise<Response>) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try { return await run(user.id); } catch (err) {
    console.error("sharing failed", err);
    return NextResponse.json({ error: "Couldn't change sharing. Try again." }, { status: 500 });
  }
}

export const GET = (request: Request) => guarded(request, async (id) => NextResponse.json(await state(id), { headers: noStore }));

/** On shares each fish logged from now on; off stops new shares at once. */
export const PUT = (request: Request) => guarded(request, async (id) => {
  const read = z.object({ on: z.boolean() }).strict().safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Say on or off." }, { status: 400 });
  await saveSharedReports(db(), id, read.data.on ? "yes" : "no", currentTime());
  return NextResponse.json(await state(id), { headers: noStore });
});

/** "Delete what I shared before": every catch this angler shared, gone from every total in this request. */
export const DELETE = (request: Request) => guarded(request, async (id) => {
  const deleted = await deleteShares(db(), id);
  return NextResponse.json({ ...(await state(id)), deleted }, { headers: noStore });
});
