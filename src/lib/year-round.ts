/**
 * The words the result screen uses for the season (docs/YEAR-ROUND.md): which rules applied and what decided it,
 * the period's targets, and the cold-water notices. Pure, so the sentences can be tested without a screen.
 * No sentence here rates the day or says a launch is open.
 */
import type { Season } from "@recommender/engine";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A day of the year held as month times 100 plus day: 415 reads "April 15". */
export const dayName = (monthDay: number) => `${MONTHS[Math.floor(monthDay / 100) - 1] ?? ""} ${monthDay % 100}`;

/** "Brown trout, steelhead and coho": the period's targets, first one first. */
export function targetsLine(targets: readonly string[]): string {
  const words = targets.map((t, i) => (i === 0 ? t : t.toLowerCase()));
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export interface SeasonLimits { max_f: number; days: number; start: number; end: number; guard_start: number; guard_end: number }

/**
 * Which rules applied and what decided it. Null in the summer months when nothing needs saying:
 * the Chinook rules always apply then, and the line appears only when a cold surface might suggest otherwise.
 */
export function seasonLine(season: Pick<Season, "cold" | "basis" | "temp_f">, station: { name: string; days: number } | null, limits: SeasonLimits): string | null {
  const rules = season.cold ? "Cold-water rules apply" : "Chinook rules apply";
  const side = season.cold ? `below the ${limits.max_f} °F line` : `not below the ${limits.max_f} °F line`;
  const temp = season.temp_f === null ? null : Math.round(season.temp_f);
  if (season.basis === "summer_guard") {
    return temp !== null && temp < limits.max_f
      ? `${rules}. The surface is ${temp} °F, but from ${dayName(limits.guard_start)} to ${dayName(limits.guard_end)} cold water at the surface is read as an upwelling, not as the cold season.`
      : null;
  }
  if (season.basis === "measured" && station) return `${rules}. The surface at ${station.name} averaged ${temp} °F over ${station.days === limits.days ? `the last ${limits.days} days` : `${station.days} of the last ${limits.days} days`}, ${side}.`;
  if (season.basis === "measured") return `${rules}. The surface averaged ${temp} °F, ${side}.`;
  if (season.basis === "modeled") return `${rules}. No station gave a surface temperature, so NOAA's lake model decided: it puts the surface at ${temp} °F, ${side}. That is modeled, not measured.`;
  return `${rules}. No surface temperature is available for this date, so the calendar decided: the cold-water rules run from ${dayName(limits.start)} to ${dayName(limits.end)}.`;
}

export const COLD_WATER_NOTICE = "Water this cold is dangerous within minutes. Wear a life jacket, and tell someone your plan.";
export const ICE_NOTICE = "The app cannot see ice. It does not know whether a launch or harbor is open.";
export const REGULATIONS_NOTE = "The app does not say what may be kept. Lake trout seasons differ by area, and some ports have special November rules, such as single-pointed hooks. Check before you go.";
/** The Michigan DNR's own short link to its regulation summaries, which hold the current Fishing Regulations. */
export const REGULATIONS_URL = "https://www.michigan.gov/dnrdigests";
export const REGULATIONS_LINK_TEXT = "Michigan Fishing Regulations";

/** What the rules cover, said for the period in use. */
export const coverageLimit = (season: Pick<Season, "cold">) =>
  season.cold
    ? "The cold-water rules come from captains' articles and are thinner than the summer rules. They cover Lake Michigan only."
    : "From April to October the rules cover Chinook on Lake Michigan only.";
