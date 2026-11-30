import { NextResponse } from "next/server";
import { z } from "zod";
import { readChoices, saveImproveApp } from "@/server/account";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The signed-in angler's answers. A null improve_app means the question has not been answered. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try { return NextResponse.json(await readChoices(db(), user.id), { headers: noStore }); } catch (err) {
    console.error("choices read failed", err);
    return NextResponse.json({ error: "Couldn't load your choices. Try again." }, { status: 500 });
  }
}

const body = z.object({ improve_app: z.enum(["yes", "no"]) }).strict();

/** Records the improve-the-app answer, at first sign-in or when changed in My data. */
export async function PUT(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const read = body.safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Answer Yes or No." }, { status: 400 });
  try {
    await saveImproveApp(db(), user.id, read.data.improve_app, currentTime());
    return NextResponse.json(await readChoices(db(), user.id), { headers: noStore });
  } catch (err) {
    console.error("choices save failed", err);
    return NextResponse.json({ error: "Couldn't save your answer. Try again." }, { status: 500 });
  }
}
