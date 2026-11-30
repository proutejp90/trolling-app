import { NextResponse } from "next/server";
import { z } from "zod";
import { agentConfigured, callExtract } from "@/server/agent/client";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { ingestReports } from "@/server/jobs/reports";
import { jobAllowed } from "@/server/job-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({ ids: z.array(z.string().regex(/^MIDNR-[0-9a-f]+$/)).max(5).optional(), reextract: z.boolean().optional() }).strict();

/**
 * Called by the host's scheduler twice a week, or on demand by the "Read DNR reports" workflow.
 * A body can name bulletins to read, or read again. The shared secret, or GitHub's token for that workflow.
 */
export async function POST(request: Request) {
  if (!(await jobAllowed(request, "dnr-reports.yml"))) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "The request is not in the expected shape." }, { status: 400 });
  return NextResponse.json(await ingestReports(db(), currentTime(), { call: agentConfigured() ? callExtract : null, ...parsed.data }));
}
