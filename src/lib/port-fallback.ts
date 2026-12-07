/**
 * New ports with no shared data (docs/LAKES-WALLEYE-SPEC.md, section 11). A port on a lake with basins shows the first
 * of these that exists: its own shared figures, its basin's, the latest state agency report, or the rules' starting
 * pattern. Each level is labeled, and the levels are never mixed in one figure. Lake Michigan ports have no basin and
 * are not part of this.
 */
export type FallbackLevel = "port" | "basin" | "report" | "pattern";

/** A basin as a sentence names it. */
export const BASIN_NAME: Record<string, string> = { erie_west: "the Western Basin", saginaw_inner: "inner Saginaw Bay", saginaw_outer: "outer Saginaw Bay" };
export const basinName = (basin: string) => BASIN_NAME[basin] ?? basin.replace(/_/g, " ");

export const FALLBACK_PROMPT = "Log a trip to start this port's numbers.";
export const PATTERN_LABEL = "Starting pattern. No catches logged here yet.";
const AGENCY: Record<string, string> = { michigan_dnr: "Michigan DNR" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-08-19" as "Aug 19". */
const shortDate = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

export interface FallbackInput {
  /** Anglers a shared figure needs. */
  min: number;
  /** Anglers who shared at the port in the window. */
  port_anglers: number;
  /** The port's basin, and the anglers who shared anywhere in it. */
  basin: { id: string; anglers: number };
  /** The newest agency report that covers the port, if one is recent enough. */
  report: { source: string; report_date: string } | null;
}
export interface Fallback { level: FallbackLevel; /** What the figure is, said above it. Null for the port's own. */ label: string | null; /** Said under every level but the port's own. */ prompt: string | null }

export function fallbackFor(i: FallbackInput): Fallback {
  if (i.port_anglers >= i.min) return { level: "port", label: null, prompt: null };
  if (i.basin.anglers >= i.min) return { level: "basin", label: `Across ${basinName(i.basin.id)}`, prompt: FALLBACK_PROMPT };
  if (i.report) return { level: "report", label: `${AGENCY[i.report.source] ?? i.report.source} report, ${shortDate(i.report.report_date)}`, prompt: FALLBACK_PROMPT };
  return { level: "pattern", label: PATTERN_LABEL, prompt: FALLBACK_PROMPT };
}
