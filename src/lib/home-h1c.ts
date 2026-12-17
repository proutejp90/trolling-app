/**
 * The words on Home's H1·C cards (docs/HOME-H1C.md), with no React in them: the trip card's date line, the
 * confidence line, the line under Start a trip and the water card's readings note. Nothing here rates the day.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });

/** Under the port on the trip card: "Today, Wed Oct 14 · 10:02 AM", or "Thu, Oct 15 · 10:02 AM". No update yet, nothing after the day. */
export function tripDateLine(d: { date: string; today: string; updatedAt: string | null; stale: boolean }, timeZone: string): string {
  const at = new Date(`${d.date}T12:00:00Z`);
  const wd = WEEKDAYS[at.getUTCDay()]!, md = `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
  const day = d.date === d.today ? `Today, ${wd} ${md}` : `${wd}, ${md}`;
  if (!d.updatedAt) return day;
  return `${day} · ${d.stale ? "Stale · " : ""}${clock(d.updatedAt, timeZone)}`;
}

const MAX_CLAUSE = 48;
/** A sentence's first clause, as it reads after a dot: "no buoy near Muskegon is reporting". Null when empty or too long for one line. */
export function firstClause(sentence: string | null | undefined): string | null {
  const s = (sentence ?? "").trim();
  if (!s) return null;
  const cut = s.split(/[,;.:]\s|[.;]$|\s[–—]\s/)[0]!.trim().replace(/[.,;:]$/, "");
  if (!cut || cut.length > MAX_CLAUSE) return null;
  // An acronym keeps its capitals ("NOAA's"); any other first word reads mid-line.
  return /^[A-Z][A-Z]/.test(cut) ? cut : cut[0]!.toLowerCase() + cut.slice(1);
}

const LEVEL_WORD = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } as const;
/**
 * Under Run this today: "Low confidence · depth comes from the brown trout rules · readings 3:01 PM". The reason is the
 * first one that fits a line: the agent's, then the template's. With none, the level stands alone: the line never puts
 * words in that it wasn't given (it once said "no live readings yet" over a card of live readings).
 */
export function confidenceLine(level: keyof typeof LEVEL_WORD, reason: string | null | undefined, fallback: string | null = null, readingsAt: string | null = null): string {
  const clause = firstClause(reason) ?? firstClause(fallback);
  return [LEVEL_WORD[level], clause, readingsAt ? `readings ${readingsAt}` : null].filter(Boolean).join(" · ");
}

/** Under Start a trip: the setup's lines and the rods sheet's button. */
export function spreadLine(setup: { name: string; isDefault: boolean; lines: number } | null): { text: string; action: "Edit rods" | "Set up my rods" } {
  if (!setup || !setup.lines) return { text: "No rods set up yet", action: "Set up my rods" };
  const lines = `${setup.lines} ${setup.lines === 1 ? "line" : "lines"}`;
  return { text: `${setup.isDefault ? "Your default spread" : setup.name} · ${lines}`, action: "Edit rods" };
}

/** True when wind, waves and water all have no reading. */
export function noReadings(t: { wind: { value: string }; waves: { value: string }; water: { value: string } }): boolean {
  return [t.wind, t.waves, t.water].every((x) => x.value === "—");
}

/**
 * The water card's words. `line` stands in for the tiles when none has a reading; `note` sits under them.
 * Today: the stations the readings came from, or when the app checked. Another day: what kind of day it is.
 * Captions carry no full stop (docs/HOME-POLISH.md, 12).
 */
export function readingsNote(d: { port: string; isToday: boolean; kind: "today" | "forecast" | "beyond" | "past"; none: boolean; checked: string | null; readingsFrom: string | null; /** "Readings from Muskegon Buoy, MI". */ stations?: string | null }): { line: string | null; note: string | null } {
  if (!d.isToday) {
    const word = d.kind === "past" ? "Shown for review, not as advice" : d.kind === "beyond" ? "Forecasts do not reach this date" : "A forecast day";
    return d.none ? { line: word, note: null } : { line: null, note: word };
  }
  if (d.none) {
    return { line: `No buoy readings yet${d.checked ? ` · checked ${d.checked}` : ""}`, note: d.checked ? `${d.port}'s buoy hasn't reported for this time · checked ${d.checked}` : null };
  }
  const from = d.stations ?? (d.readingsFrom ? `Readings from ${d.readingsFrom}` : null);
  const checked = d.checked ? `${from ? "checked" : "Checked"} ${d.checked}` : null;
  return { line: null, note: [from, checked].filter(Boolean).join(" · ") || null };
}
