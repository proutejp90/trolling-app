/**
 * resolve_place_time (docs/ASK-TERN.md, 1): the port, the day and the part of day a question is about, read from
 * its words alone. Days are the angler's own, in their time zone. With no port named, the port on screen, then the
 * home port; with neither, the port is null and the answer asks.
 */
export type PartOfDay = "now" | "first_light" | "morning" | "midday" | "evening";
export interface PlaceTime {
  port: string | null;
  port_from: "question" | "current" | "home" | null;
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

export function resolvePlaceTime(text: string, ctx: { ports: readonly string[]; now: Date; timeZone: string; current: string | null; home: string | null }): PlaceTime {
  const t = ` ${norm(text)} `;
  const today = localDate(ctx.now, ctx.timeZone);
  const named = portIn(text, ctx.ports);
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
    port: named ?? fallback?.port ?? null, port_from: named ? "question" : fallback?.from ?? null,
    date, part_of_day: part, month,
  };
}
