/**
 * Everything the reports screen shows for a port and day (docs/REPORTS-SCREEN.md): the digest, every report
 * from the last 21 days for this port and its neighbors that counts for the season's species, and the
 * grouped row of anglers on this app. The recommendation is rebuilt here; nothing the browser sends is trusted.
 */
import { z } from "zod";
import { recommend, recommendInput } from "../recommend";
import { digestForRec, type SummaryDeps } from "../summaries/make";
import type { Digest } from "../summaries/schema";
import { appLine, reportLine, speciesNote } from "./screen";

export const reportsInput = recommendInput.pick({ port: true, date: true, target: true });

export interface ReportsScreen {
  port: string; date: string;
  /** "Cold-season species." and the like: whose reports the list holds. */
  species_note: string;
  digest: Digest;
  reports: { port: string; report_date: string; nearby: boolean; distance_mi: number; line: string }[];
  /** One row for anglers on this app, only when three or more shared catches here in the window. */
  app: { first: string; last: string; anglers: number; line: string } | null;
  /** Set when the newest report is too old to use: the sentence that says so. */
  paused: string | null;
}

export async function reportsFor(raw: z.input<typeof reportsInput>, deps: SummaryDeps): Promise<ReportsScreen> {
  const input = reportsInput.parse(raw);
  const rec = await recommend({ ...input, answers: {} }, { db: deps.db, now: deps.now, store: false, user: deps.user });
  const { digest, facts, app } = await digestForRec(rec, input.date, deps);
  return {
    port: rec.conditions.port.name, date: input.date,
    species_note: speciesNote({ cold: rec.season.cold, target: rec.engine.target ?? "chinook" }),
    digest,
    // The same rows the digest was written from: the season's species, in the window.
    reports: rec.reports.filter((r) => (facts.reports as readonly object[]).includes(r)).map((r) => ({ port: r.port, report_date: r.report_date, nearby: r.distance_mi > 0, distance_mi: r.distance_mi, line: reportLine(r) })),
    app: app ? { first: app.first, last: app.last, anglers: app.anglers, line: appLine(app) } : null,
    paused: rec.reports_paused?.line ?? null,
  };
}
