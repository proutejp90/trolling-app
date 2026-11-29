import { NextResponse } from "next/server";
import { logCsv } from "@/lib/log-stats";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { loadLogData } from "@/server/log/data";

export const dynamic = "force-dynamic";

/** The signed-in angler's whole log as one CSV file. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to export your log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  try {
    const csv = logCsv(await loadLogData(db(), user.id));
    // The byte-order mark makes a spreadsheet read the file as UTF-8.
    return new NextResponse(`${String.fromCharCode(0xfeff)}${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="trolling-log.csv"', "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("log export failed", err);
    return NextResponse.json({ error: "Couldn't export your log. Try again." }, { status: 500 });
  }
}
