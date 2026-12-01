/**
 * The reports screen's words (docs/REPORTS-SCREEN.md). Every line is written here, in code, from the stored
 * fields of a validated report row. A report's own notes are untrusted text and are never shown or repeated.
 */
import type { AppGroup } from "../summaries/facts";
import type { ReportRow } from "../agent/schema";
import { SPECIES_NAME } from "./use";

const list = (words: string[]) => (words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
const plural = (lure: string) => (/flasher and fly$/i.test(lure) ? lure : /fly$/i.test(lure) ? lure.replace(/fly$/i, "flies") : /(s|spawn|meat)$/i.test(lure) ? lure : `${lure}s`);
const name = (s: string) => SPECIES_NAME[s] ?? s.replace(/_/g, " ");
const range = (min: number | null, max: number | null) => (min === null || max === null ? null : min === max ? `${min}` : `${min} to ${max}`);
const PLACE = { boat: "from boats on the lake", pier: "off the pier", harbor: "in the harbor" } as const;
const LURE_TYPE: Record<string, string> = { spoon: "spoons", plug: "plugs", flasher_fly: "flasher and fly", meat_rig: "meat rigs" };

/** "Lake trout and Chinook 80 to 110 ft down in 90 to 170 ft of water, on spoons and flasher and flies, from boats on the lake." */
export function reportLine(row: ReportRow): string {
  const species = list((row.all_species ?? [row.species]).map(name));
  const down = range(row.lure_depth_min_ft, row.lure_depth_max_ft), water = range(row.water_depth_min_ft, row.water_depth_max_ft);
  const lures = (row.all_lures ?? row.lures).map(plural);
  const depth = [down ? ` ${down} ft down` : "", water ? ` in ${water} ft of water` : ""].join("");
  const parts = [`${species.charAt(0).toUpperCase()}${species.slice(1)}${depth}`, lures.length ? `on ${list(lures)}` : null, PLACE[row.fished_from ?? "boat"]].filter(Boolean);
  return `${parts.join(", ")}.`;
}

/** The grouped row for anglers on this app: how many anglers and fish, how deep, on what. No name, no trip, no place. */
export function appLine(g: AppGroup): string {
  const depth = g.depth_ft ? range(g.depth_ft.min, g.depth_ft.max) : null;
  const lures = g.lure_types.map((t) => LURE_TYPE[t] ?? t);
  const rest = [depth ? `${depth} ft down` : null, lures.length ? `on ${list(lures)}` : null].filter(Boolean);
  return `${g.anglers} anglers reported ${g.catches} fish${rest.length ? `, ${rest.join(", ")}` : ""}.`;
}

/** Whose reports the list holds: the season's species, or the trout target alone. */
export function speciesNote(s: { cold: boolean; target: string }): string {
  if (s.target === "brown_trout") return "Brown trout only.";
  if (s.target === "lake_trout") return "Lake trout only.";
  return s.cold ? "Cold-season species." : "Chinook and salmon.";
}
