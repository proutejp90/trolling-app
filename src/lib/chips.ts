/**
 * What the chips and indicators say. Pure functions: the screens only draw
 * what these return, and every limit comes in as an argument from the thresholds.
 */
import type { SetupTarget } from "@recommender/engine";
import { clarityName } from "./clarity";

// The same tones Waterline's Chip takes.
export type ChipTone = "neutral" | "lume" | "sonar" | "warn" | "alert";
export interface Chip { text: string; tone: ChipTone }

/** How old the water reading behind the depth is. Success up to the fresh limit, warning past it. */
export function dataAge(ageMinutes: number | null, freshHours: number, model?: { forecast: boolean } | null): Chip {
  // The lake model is not a reading, so it gets no fresh-or-stale tone: only what it is and how old the run is.
  if (model) return { text: model.forecast ? "Model forecast" : ageMinutes !== null && ageMinutes >= 60 ? `Model run ${Math.round(ageMinutes / 60)} h old` : "Model run under 1 h old", tone: "lume" };
  if (ageMinutes === null) return { text: "No live water data", tone: "neutral" };
  const text = ageMinutes < 60 ? `Buoy ${ageMinutes} min old` : `Buoy ${Math.round(ageMinutes / 60)} h old`;
  return { text, tone: ageMinutes <= freshHours * 60 ? "lume" : "warn" };
}

/** A station reading is stale past the stale limit. At the limit it is not. */
export const isStale = (ageMinutes: number, staleHours: number) => ageMinutes > staleHours * 60;

interface ChipInput {
  water: { temp_f: number | null; has_station: boolean; modeled?: boolean };
  inputs: { sky: string | null; wind_calm: boolean | null; clarity: string | null };
  sources: { sky: "forecast" | "you" | "time of day" | null; wind: "forecast" | "buoy" | "you" | null; depth_kind: "probe" | "buoy" | "model" | "report" | "break" | "lure" | "marks" | "default" | "cold" | null };
  upwelling: boolean;
}

const WHO: Record<string, { word: string; tone: ChipTone }> = {
  you: { word: "you", tone: "neutral" }, buoy: { word: "buoy", tone: "sonar" }, forecast: { word: "forecast", tone: "lume" }, "time of day": { word: "time of day", tone: "neutral" },
};
const DEPTH: Record<string, Chip> = {
  probe: { text: "Depth · your probe", tone: "sonar" }, buoy: { text: "Depth · buoy", tone: "sonar" }, model: { text: "Depth · modeled", tone: "lume" }, report: { text: "Depth · DNR report", tone: "warn" }, break: { text: "Depth · your break", tone: "neutral" },
  lure: { text: "Depth · your lure depth", tone: "neutral" }, marks: { text: "Depth · your sonar marks", tone: "neutral" }, default: { text: "Depth · month default", tone: "warn" }, cold: { text: "Depth · cold-water rules", tone: "warn" },
};

/** One row per input the engine used: what it is, its value, and where it came from. The tone is the source's dot. */
export interface BasisRow { label: string; value: string; source: string; tone: ChipTone }

export function basisRows(r: ChipInput, target: SetupTarget = "salmon_trout"): BasisRow[] {
  const rows: BasisRow[] = [];
  if (r.water.modeled && r.water.temp_f !== null) rows.push({ label: "Water", value: `${r.water.temp_f} °F`, source: "modeled", tone: "lume" });
  else if (r.water.has_station && r.water.temp_f !== null) rows.push({ label: "Water", value: `${r.water.temp_f} °F`, source: "buoy", tone: "sonar" });
  if (r.inputs.sky && r.sources.sky) rows.push({ label: "Sky", value: r.inputs.sky.replace("_", " "), source: WHO[r.sources.sky]!.word, tone: WHO[r.sources.sky]!.tone });
  if (r.inputs.wind_calm !== null && r.sources.wind) rows.push({ label: "Wind", value: r.inputs.wind_calm ? "calm" : "breezy", source: WHO[r.sources.wind]!.word, tone: WHO[r.sources.wind]!.tone });
  if (r.inputs.clarity && r.inputs.clarity !== "unknown") rows.push({ label: "Clarity", value: target === "walleye" ? (clarityName(r.inputs.clarity, target)?.toLowerCase() ?? r.inputs.clarity) : r.inputs.clarity, source: "you", tone: "neutral" });
  if (r.sources.depth_kind) { const d = DEPTH[r.sources.depth_kind]!; rows.push({ label: "Depth", value: "", source: d.text.replace("Depth · ", ""), tone: d.tone }); }
  if (r.upwelling) rows.push({ label: "Upwelling", value: "likely", source: "wind history", tone: "sonar" });
  return rows;
}

/** The same inputs as chip words: "Water 60.3 °F · buoy", "Depth · your break". */
export const basisText = (b: BasisRow) => `${b.label}${b.value ? ` ${b.value}` : ""} · ${b.source}`;

/** One chip per input the engine used, each saying the value and where it came from. The tone is the dot. */
export function conditionChips(r: ChipInput, target: SetupTarget = "salmon_trout"): Chip[] {
  return basisRows(r, target).map((b) => ({ text: basisText(b), tone: b.tone }));
}

/** Meridian: never more than three badges in a row. The rest collapse into "+2". */
export function capBadges<T>(badges: T[], max = 3): { shown: T[]; more: number } {
  return badges.length <= max ? { shown: badges, more: 0 } : { shown: badges.slice(0, max - 1), more: badges.length - (max - 1) };
}

/** Status of one group of questions: how many still need an answer. */
export const groupStatus = (left: number): Chip => (left === 0 ? { text: "Done", tone: "lume" } : { text: `${left} left`, tone: "neutral" });
