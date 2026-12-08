/**
 * What a port links out to (docs/LAKES-WALLEYE-SPEC.md, 8 and 9): the agency page for its limits, Lake Erie's
 * seasonal notices, and what the trip needs to say a border is near. Links and status lines only. The app never
 * states a limit, a season, a licence rule or whether a bloom is where the boat is.
 */
import type { Queryable } from "./db";

export type NoticeKind = "algae" | "low_oxygen";
/** The spec's status lines, word for word. */
export const NOTICE_TEXT: Record<NoticeKind, string> = { algae: "Algae bloom forecast active", low_oxygen: "Low oxygen forecast near the bottom" };
/** The lakes the Ontario line crosses. Lake Michigan is all United States water. */
const BORDER_LAKES = ["huron", "st_clair", "erie"];

export interface PortLimits {
  /** The page of the agency that sets this port's limits, when the app has one. */
  link: { url: string; jurisdiction: string } | null;
  notices: { kind: NoticeKind; text: string; url: string }[];
  /** On a lake with a border: how near counts, in miles, and each jurisdiction's page by its code. */
  border: { miles: number; links: Record<string, string> } | null;
}
export const NO_LIMITS: PortLimits = { link: null, notices: [], border: null };

/** Month and day in the port's own time zone, as the notices' seasons are written. */
const monthDay = (now: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", day: "2-digit" }).formatToParts(now);
  return `${parts.find((p) => p.type === "month")!.value}-${parts.find((p) => p.type === "day")!.value}`;
};
/** Both ends count. A season may run over the new year. */
export const inSeason = (day: string, start: string, end: string) => (start <= end ? day >= start && day <= end : day >= start || day <= end);

export async function portLimits(q: Queryable, portName: string, now: Date): Promise<PortLimits> {
  const port = (await q.query(
    "select lake, basin, jurisdiction, target_species, coalesce(time_zone, 'America/Detroit') as time_zone from public.ports where name = $1 and active", [portName])).rows[0];
  if (!port) return NO_LIMITS;
  const [links, notices, miles] = await Promise.all([
    q.query("select jurisdiction, species, url from public.regulation_links where lake = $1 order by species nulls last", [port.lake]),
    q.query("select kind, season_start, season_end, url from public.lake_notices where active and lake = $1 and (basin is null or basin = $2) order by kind", [port.lake, port.basin]),
    q.query("select value from public.thresholds where name = 'border_notice_miles'"),
  ]);
  const species = (port.target_species ?? []) as string[];
  // A link for one of the port's species comes before the lake's general link.
  const fits = links.rows.filter((r) => r.species === null || species.includes(r.species));
  const own = fits.find((r) => r.jurisdiction === port.jurisdiction);
  const today = monthDay(now, port.time_zone);
  const byCode: Record<string, string> = {};
  for (const r of fits) byCode[r.jurisdiction] ??= r.url;
  const m = Number(miles.rows[0]?.value);
  return {
    link: own ? { url: own.url, jurisdiction: own.jurisdiction } : null,
    notices: notices.rows.filter((r) => inSeason(today, r.season_start, r.season_end)).map((r) => ({ kind: r.kind as NoticeKind, text: NOTICE_TEXT[r.kind as NoticeKind], url: r.url })),
    border: BORDER_LAKES.includes(port.lake) && Number.isFinite(m) && m > 0 ? { miles: m, links: byCode } : null,
  };
}

/**
 * The same links and notices for Ask Waypoint (docs/LAKES-WALLEYE-SPEC.md, 12): every jurisdiction's page on the
 * port's lake, the port's own jurisdiction, and each notice that covers the port with whether it is showing now.
 * A notice's season is never handed on, only whether today is inside it.
 */
export async function portLinks(q: Queryable, portName: string, now: Date): Promise<{ own: string | null; byCode: Record<string, string>; notices: { kind: NoticeKind; text: string; url: string; showing: boolean }[] }> {
  const port = (await q.query(
    "select lake, basin, jurisdiction, target_species, coalesce(time_zone, 'America/Detroit') as time_zone from public.ports where name = $1 and active", [portName])).rows[0];
  if (!port) return { own: null, byCode: {}, notices: [] };
  const [links, notices] = await Promise.all([
    q.query("select jurisdiction, species, url from public.regulation_links where lake = $1 order by species nulls last", [port.lake]),
    q.query("select kind, season_start, season_end, url from public.lake_notices where active and lake = $1 and (basin is null or basin = $2) order by kind", [port.lake, port.basin]),
  ]);
  const species = (port.target_species ?? []) as string[];
  const byCode: Record<string, string> = {};
  for (const r of links.rows) if (r.species === null || species.includes(r.species)) byCode[r.jurisdiction] ??= r.url;
  const today = monthDay(now, port.time_zone);
  return {
    own: port.jurisdiction ?? null, byCode,
    notices: notices.rows.map((r) => ({ kind: r.kind as NoticeKind, text: NOTICE_TEXT[r.kind as NoticeKind], url: r.url, showing: inSeason(today, r.season_start, r.season_end) })),
  };
}
