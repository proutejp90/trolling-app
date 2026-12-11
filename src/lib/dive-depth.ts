/**
 * Where a dive depth comes from (docs/LAKES-WALLEYE-SPEC.md, section 7), in this order: the angler's own depths, the
 * anglers' shared ticked-bottom depths, a maker's published figure, and then nothing known. Every figure is shown
 * with where it came from. Nothing here is Precision Trolling's: no number is copied, imported or pasted from it.
 */
import { z } from "zod";

export const LINE_TYPES = ["mono", "fluoro", "braid", "lead_core", "copper", "wire"] as const;
export type LineType = (typeof LINE_TYPES)[number];
export const LINE_TYPE_NAME: Record<LineType, string> = { mono: "Mono", fluoro: "Fluorocarbon", braid: "Braid", lead_core: "Lead core", copper: "Copper", wire: "Wire" };
export type DepthMethod = "ticked_bottom" | "typed" | "maker";

/** One measured or published depth: what ran, on what line, how far back, how fast, and how deep it went. */
export interface DiveObservation {
  id: string; lure_model_id: string | null; device_id: string | null;
  line_type: string | null; line_test_lb: number | null;
  feet_out: number; speed_mph: number | null; depth_ft: number;
  method: DepthMethod; created_at: string;
  source_url?: string | null; source_note?: string | null;
}
/** A row in My depths, with its lure named. */
export interface MyDepth extends DiveObservation { lure_name: string | null }

/** A depth an angler types into My depths. It names a lure from the catalog or a device in the angler's words, or both. */
export const depthInput = z.object({
  lure_model_id: z.string().uuid().nullable().default(null),
  /** The angler's own words ("Jet Diver 30"). Untrusted text: stored and shown, never acted on. */
  device_id: z.string().trim().min(1).max(60).nullable().default(null),
  line_type: z.enum(LINE_TYPES).nullable().default(null),
  line_test_lb: z.number().min(1).max(200).nullable().default(null),
  feet_out: z.number().min(1).max(1000),
  speed_mph: z.number().min(0.5).max(10).nullable().default(null),
  depth_ft: z.number().min(1).max(400),
}).strict().refine((d) => d.lure_model_id !== null || d.device_id !== null, { message: "Name the lure or the device." });
export type DepthInput = z.infer<typeof depthInput>;

/** Feet out is compared in steps of this many feet: 78 and 82 ft back are both "80". A starting value. */
export const FEET_OUT_STEP = 10;
export const feetOutBand = (feet: number): number => Math.round(feet / FEET_OUT_STEP) * FEET_OUT_STEP;
/** A line class is the kind of line and its test: 10 lb mono. A row that names neither matches only rows that name neither. */
export const lineClass = (type: string | null | undefined, test: number | null | undefined): string => `${type ?? ""}:${test ?? ""}`;

export interface DepthQuery { lure_model_id: string | null; device_id: string | null; line_type: string | null; line_test_lb: number | null; feet_out: number }
const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
/** The same lure (or the same device when no lure is named), the same line class, and feet out in the same step. */
export function matches(row: Pick<DiveObservation, "lure_model_id" | "device_id" | "line_type" | "line_test_lb" | "feet_out">, q: DepthQuery): boolean {
  const what = q.lure_model_id ? row.lure_model_id === q.lure_model_id && same(row.device_id, q.device_id) : row.lure_model_id === null && q.device_id !== null && same(row.device_id, q.device_id);
  return what && lineClass(row.line_type, row.line_test_lb) === lineClass(q.line_type, q.line_test_lb) && feetOutBand(row.feet_out) === feetOutBand(q.feet_out);
}

export const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

export type DepthSource = "mine" | "shared" | "maker" | "unknown";
export interface DepthAnswer { depth_ft: number | null; source: DepthSource; /** How the figure is labeled wherever it is shown. */ label: string; anglers?: number; source_url?: string | null }

export const UNKNOWN_DEPTH = "Start 60 to 80 ft back. Depth unknown; tick bottom once and Waypoint will remember it.";
export const depthLabel = (source: DepthSource, anglers = 0): string =>
  source === "mine" ? "from your depths" : source === "shared" ? `from ${anglers} Waypoint anglers` : source === "maker" ? "maker's figure" : UNKNOWN_DEPTH;

/**
 * The depth to show for a lure on a line at a distance back. The angler's own latest matching depth wins; then the
 * shared median, only when enough anglers stand behind it; then a maker's figure; then nothing, said plainly.
 */
export function depthFor(q: DepthQuery, known: {
  mine: readonly DiveObservation[]; shared: { depth_ft: number; anglers: number } | null; maker: readonly DiveObservation[]; minAnglers: number;
}): DepthAnswer {
  const own = known.mine.filter((r) => r.method !== "maker" && matches(r, q)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  if (own) return { depth_ft: own.depth_ft, source: "mine", label: depthLabel("mine") };
  if (known.shared && known.shared.anglers >= known.minAnglers) return { depth_ft: known.shared.depth_ft, source: "shared", label: depthLabel("shared", known.shared.anglers), anglers: known.shared.anglers };
  const printed = known.maker.filter((r) => r.method === "maker" && matches(r, q))[0];
  if (printed) return { depth_ft: printed.depth_ft, source: "maker", label: depthLabel("maker"), source_url: printed.source_url ?? null };
  return { depth_ft: null, source: "unknown", label: UNKNOWN_DEPTH };
}

const num = (n: number) => String(Math.round(n * 10) / 10);
/** A row of My depths in one line: "80 ft back at 2 mph: 18 ft down". */
export const depthLine = (r: Pick<DiveObservation, "feet_out" | "speed_mph" | "depth_ft">): string =>
  `${num(r.feet_out)} ft back${r.speed_mph !== null ? ` at ${num(r.speed_mph)} mph` : ""}: ${num(r.depth_ft)} ft down`;
/** The line a row was on: "10 lb mono", "Braid", or nothing when it was not given. */
export const lineWords = (r: Pick<DiveObservation, "line_type" | "line_test_lb">): string | null => {
  const name = r.line_type ? (LINE_TYPE_NAME as Record<string, string>)[r.line_type] ?? r.line_type : null;
  return name && r.line_test_lb !== null ? `${num(r.line_test_lb)} lb ${name.toLowerCase()}` : name;
};
/** How a row got into My depths. */
export const methodWords = (m: DepthMethod): string => (m === "ticked_bottom" ? "Ticked bottom" : m === "typed" ? "Typed in" : "Maker's figure");

/** What took the lure down, in a few words, from a delivery record: "2 oz snap weight", "3 colors lead core". Null for a flat line. */
export function deviceWords(p: { delivery_method?: string | null; weight_oz?: number | null; leadcore_colors?: number | null; diver_model?: string | null; diver_setting?: number | null }): string | null {
  const n = (v: number) => String(Math.round(v * 10) / 10);
  switch (p.delivery_method) {
    case "snap_weight": return p.weight_oz ? `${n(p.weight_oz)} oz snap weight` : "Snap weight";
    case "inline_weight": return p.weight_oz ? `${n(p.weight_oz)} oz inline weight` : "Inline weight";
    case "bottom_bouncer": return p.weight_oz ? `${n(p.weight_oz)} oz bottom bouncer` : "Bottom bouncer";
    case "lead_core": return p.leadcore_colors ? `${n(p.leadcore_colors)} colors lead core` : "Lead core";
    case "mini_diver": return p.diver_model ? `${p.diver_model}${p.diver_setting ? `, setting ${n(p.diver_setting)}` : ""}` : "Diver";
    case "downrigger": return "Downrigger";
    default: return null;
  }
}

/** Feet of line out that put a lure at a depth, with where the figure came from. */
export interface LineLead { feet_out: number; depth_ft: number; label: string }
/**
 * The lead for one line of a spread, from the angler's own depths: a depth for the same lure behind the same weight
 * or diver (or the same nothing, on a flat line) that ran inside the setup's depth. Of those, the one nearest the
 * line's depth, the newest on a tie. Null when the angler has none: the app does not work one out.
 */
export function leadFor(line: { lure_model_id: string | null; device: string | null; depth_ft: number; range: { min: number; max: number } }, mine: readonly DiveObservation[]): LineLead | null {
  const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  if (!line.lure_model_id) return null;
  const best = mine
    .filter((r) => r.method !== "maker" && r.lure_model_id === line.lure_model_id && same(r.device_id, line.device) && r.depth_ft >= line.range.min && r.depth_ft <= line.range.max)
    .sort((a, b) => Math.abs(a.depth_ft - line.depth_ft) - Math.abs(b.depth_ft - line.depth_ft) || Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  return best ? { feet_out: best.feet_out, depth_ft: best.depth_ft, label: depthLabel("mine") } : null;
}

const METHOD_WORDS: Record<string, string> = { flat_line: "Flat line", snap_weight: "Snap weight", inline_weight: "Inline weight", bottom_bouncer: "Bottom bouncer", lead_core: "Lead core", mini_diver: "Diver", downrigger: "Downrigger" };
/** How a line of the spread gets down, in words: "2 oz snap weight", "Flat line". */
export const deliveryWords = (d: { delivery_method: string; weight_oz?: number | null; leadcore_colors?: number | null; diver_model?: string | null; diver_setting?: number | null }): string =>
  deviceWords(d) ?? METHOD_WORDS[d.delivery_method] ?? "Flat line";
/** Where a board line goes: "Port side, outside". Null for a line off the boat itself. */
export const placeWords = (l: { side?: string | null; board_position?: string | null }): string | null =>
  (l.side ? `${l.side === "port" ? "Port" : "Starboard"} side${l.board_position ? `, ${l.board_position}` : ""}` : null);
/** A line's lead in words: "120 ft out ran 22 ft, from your depths". With none known, that it is not known; nothing for a downrigger. */
export const leadWords = (l: { lead?: LineLead | null; delivery?: { delivery_method: string } | null }): string | null =>
  (!l.delivery || l.delivery.delivery_method === "downrigger" ? null : l.lead ? `${num(l.lead.feet_out)} ft out ran ${num(l.lead.depth_ft)} ft, ${l.lead.label}` : "Feet out not known yet");
