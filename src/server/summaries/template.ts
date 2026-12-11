/** The lines shown when no AI summary is available: filled in straight from the facts (docs/AI-SUMMARIES.md, 1.6). */
import { SPECIES_NAME } from "../reports/use";
import type { BriefFacts, DigestFacts } from "./facts";

/** "north-northwest" to "NNW": each word's compass letters. */
const POINT = (word: string) => word.split("-").map((w) => w.replace("north", "N").replace("south", "S").replace("east", "E").replace("west", "W")).join("");
/** One depth for a range, as the board writes it: the middle, to the nearest 5 ft. */
const near = (min: number, max: number) => (min === max ? min : Math.round((min + max) / 10) * 5);

export function templateBrief(f: BriefFacts): { headline: string } {
  const parts: string[] = [];
  // A walleye port's line starts with where it is (docs/LAKES-WALLEYE-SPEC.md, 12).
  const where = f.walleye ? `${[f.walleye.lake, f.walleye.basin].filter(Boolean).join(", ")}.` : null;
  if (f.surface) parts.push(`Surface ${f.surface.temp_f} °F.`);
  if (f.break) parts.push(`Break near ${near(f.break.min_ft, f.break.max_ft)} ft.`);
  if (f.wind_now) parts.push(`Wind ${POINT(f.wind_now.from)} at ${f.wind_now.speed_mph} mph.`);
  if (f.walleye?.clarity) parts.push(`Water ${f.walleye.clarity.toLowerCase()}.`);
  if (where) return { headline: [where, ...(parts.length ? parts : [f.day_kind === "today" ? "No readings for this port right now." : "No readings for this date."])].join(" ") };
  return { headline: parts.length ? parts.join(" ") : f.day_kind === "today" ? "No readings for this port right now." : "No readings for this date." };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function templateDigest(f: DigestFacts): string {
  const names = f.species.map((s) => SPECIES_NAME[s] ?? s.replace(/_/g, " "));
  const who = names.length ? `${list(names)} in reports` : "Fish in reports";
  const first = `${who.charAt(0).toUpperCase()}${who.slice(1)}${f.depth_ft ? `, ${f.depth_ft.min} to ${f.depth_ft.max} ft down` : ""}.`;
  return f.newest_report ? `${first} Newest report ${day(f.newest_report)}.` : first;
}
