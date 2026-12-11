/**
 * resolve_place_time (docs/ASK-TERN.md, 1): the port, the day and the part of day a question is about, read from
 * its words alone. Days are the angler's own, in their time zone. With no port named, the port on screen, then the
 * home port; with neither, the port is null and the answer asks.
 */
import { basinName } from "@/lib/port-fallback";

export type PartOfDay = "now" | "first_light" | "morning" | "midday" | "evening";
/** A port as the resolver knows it: its lake and basin, when the app has more than one lake. */
export interface PlacePort { name: string; lake: string | null; basin: string | null }
export interface PlaceTime {
  port: string | null;
  /** "lake" and "basin": the question named a lake or a basin, and the port is that water's last-used or busiest one. */
  port_from: "question" | "current" | "home" | "lake" | "basin" | null;
  /** The lake a question named, by its name ("Lake Erie"), and the basin as a sentence names it. Null when it named a port or neither. */
  lake?: string | null;
  basin?: string | null;
  /** YYYY-MM-DD in the angler's time zone. */
  date: string;
  part_of_day: PartOfDay | null;
  /** A month named for a log question ("last August"), the most recent one before this month. */
  month: { year: number; month: number } | null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const localDate = (d: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\bst\.?\s/g, "st ").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** The port a question names: the longest port name found as whole words. */
export function portIn(text: string, ports: readonly string[]): string | null {
  const t = ` ${norm(text)} `;
  return [...ports].sort((a, b) => b.length - a.length).find((p) => t.includes(` ${norm(p)} `)) ?? null;
}

/** The words a basin answers to. "Saginaw Bay" alone is both of its halves. */
const BASIN_WORDS: [string, string[]][] = [
  ["inner saginaw bay", ["saginaw_inner"]], ["outer saginaw bay", ["saginaw_outer"]], ["saginaw bay", ["saginaw_inner", "saginaw_outer"]],
  ["western basin", ["erie_west"]], ["west basin", ["erie_west"]], ["central basin", ["erie_central"]], ["eastern basin", ["erie_east"]], ["east basin", ["erie_east"]],
];
const BASIN_SAID: Record<string, string> = { "saginaw bay": "Saginaw Bay" };

export interface Water { lake: string; lake_name: string; basin: string | null; ports: string[] }
/**
 * The lake or basin a question names, and the offered ports on it (docs/LAKES-WALLEYE-SPEC.md, 12). A lake answers
 * to its full name, and to its short name where that is not also a state's ("Erie", never "Michigan").
 */
export function waterIn(text: string, ctx: { ports?: readonly PlacePort[]; lakes?: readonly { id: string; name: string }[] }): Water | null {
  const t = ` ${norm(text)} `, rows = ctx.ports ?? [], lakes = ctx.lakes ?? [];
  const lakeName = (id: string | null) => lakes.find((l) => l.id === id)?.name ?? "";
  for (const [phrase, ids] of BASIN_WORDS) {
    if (!t.includes(` ${phrase} `)) continue;
    const ports = rows.filter((p) => p.basin && ids.includes(p.basin));
    if (ports.length) return { lake: ports[0]!.lake ?? "", lake_name: lakeName(ports[0]!.lake), basin: BASIN_SAID[phrase] ?? basinName(ids[0]!), ports: ports.map((p) => p.name) };
  }
  for (const l of lakes) {
    const full = norm(l.name), short = full.replace(/^lake /, "");
    if (!t.includes(` ${full} `) && (short === "michigan" || !t.includes(` ${short} `))) continue;
    const ports = rows.filter((p) => p.lake === l.id);
    if (ports.length) return { lake: l.id, lake_name: l.name, basin: null, ports: ports.map((p) => p.name) };
  }
  return null;
}

export interface PlaceCtx {
  ports: readonly string[]; now: Date; timeZone: string; current: string | null; home: string | null;
  /** With more than one lake: each offered port's lake and basin, the lakes, the port last used on each, and the ports from busiest down. */
  portRows?: readonly PlacePort[]; lakes?: readonly { id: string; name: string }[]; lastByLake?: Readonly<Record<string, string>>; busiest?: readonly string[];
}

export function resolvePlaceTime(text: string, ctx: PlaceCtx): PlaceTime {
  const t = ` ${norm(text)} `;
  const today = localDate(ctx.now, ctx.timeZone);
  const named = portIn(text, ctx.ports);
  // A lake or basin named with no port: the port on screen if it is on that water, else the one last used there, else
  // its busiest. The port on screen is never changed by this.
  const water = named ? null : waterIn(text, { ports: ctx.portRows, lakes: ctx.lakes });
  const onWater = water
    ? (ctx.current && water.ports.includes(ctx.current) ? { port: ctx.current, from: "current" as const }
      : { port: [ctx.lastByLake?.[water.lake], ...(ctx.busiest ?? [])].find((p) => p && water.ports.includes(p)) ?? water.ports[0]!, from: water.basin ? "basin" as const : "lake" as const })
    : null;
  const fallback = ctx.current && ctx.ports.includes(ctx.current) ? { port: ctx.current, from: "current" as const } : ctx.home && ctx.ports.includes(ctx.home) ? { port: ctx.home, from: "home" as const } : null;

  let date = today;
  if (/ (tomorrow|tmrw) /.test(t)) date = addDays(today, 1);
  else {
    const day = DAYS.findIndex((d) => t.includes(` ${d} `) || t.includes(` ${d}s `));
    if (day >= 0) {
      const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
      date = addDays(today, (day - dow + 7) % 7);
    }
  }

  const part: PartOfDay | null = / (right now|now|currently) /.test(t) ? "now"
    : / (first light|dawn|sunrise|daybreak|early) /.test(t) ? "first_light"
    : / (morning|am) /.test(t) ? "morning"
    : / (midday|noon|afternoon|lunch) /.test(t) ? "midday"
    : / (evening|tonight|dusk|sunset|night) /.test(t) ? "evening" : null;

  // A month: the most recent one that is not this month ("last August" said in October is this year's August).
  let month: PlaceTime["month"] = null;
  const m = MONTHS.findIndex((name) => t.includes(` ${name} `));
  if (m >= 0) {
    const [y, cur] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
    month = { year: m + 1 < cur ? y : y - 1, month: m + 1 };
  }

  return {
    port: named ?? onWater?.port ?? fallback?.port ?? null, port_from: named ? "question" : onWater?.from ?? fallback?.from ?? null,
    lake: water?.lake_name ?? null, basin: water?.basin ?? null,
    date, part_of_day: part, month,
  };
}
