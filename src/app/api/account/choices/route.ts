import { NextResponse } from "next/server";
import { z } from "zod";
import { readChoices, saveHomePort, saveImproveApp, saveLastPorts, saveRecaps, saveSharedReports } from "@/server/account";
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

/** One answer at a time: improve the app for everyone, or share my catches by port. */
const body = z.union([
  z.object({ improve_app: z.enum(["yes", "no"]) }).strict(),
  z.object({ shared_reports: z.enum(["yes", "no"]) }).strict(),
  /** The home port, by name; null clears it (docs/PORT-MAP-REPORTS.md, 2.1). */
  z.object({ home_port: z.string().min(1).max(80).nullable() }).strict(),
  /** The port last used on each lake, by lake id (docs/LAKES-WALLEYE-SPEC.md, 2). */
  z.object({ last_port_by_lake: z.record(z.string().min(1).max(20), z.string().min(1).max(80)).refine((r) => Object.keys(r).length <= 8) }).strict(),
  /** Trip recaps on or off (docs/VOICE-AND-RECAP.md, part 2). */
  z.object({ recaps: z.enum(["on", "off"]) }).strict(),
]);

/** Records an answer: improve the app (at first sign-in or in My data), or share my catches by port (My data only). */
export async function PUT(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const read = body.safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Answer Yes or No." }, { status: 400 });
  try {
    if ("improve_app" in read.data) await saveImproveApp(db(), user.id, read.data.improve_app, currentTime());
    else if ("shared_reports" in read.data) await saveSharedReports(db(), user.id, read.data.shared_reports, currentTime());
    else if ("recaps" in read.data) await saveRecaps(db(), user.id, read.data.recaps);
    else if ("last_port_by_lake" in read.data) await saveLastPorts(db(), user.id, read.data.last_port_by_lake);
    else await saveHomePort(db(), user.id, read.data.home_port);
    return NextResponse.json(await readChoices(db(), user.id), { headers: noStore });
  } catch (err) {
    console.error("choices save failed", err);
    return NextResponse.json({ error: "Couldn't save your answer. Try again." }, { status: 500 });
  }
}
