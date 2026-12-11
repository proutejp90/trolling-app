import type { Setup } from "./types";
import type { Delivery } from "./delivery";
import type { DELIVERY_METHODS } from "./schema";
import { readThreshold, type ThresholdMap } from "./conditions";

/**
 * The angler's rods (docs/SETUP-FLOW-SPEC.md, step 2) and the spread built from them. A row is a rod type with
 * its details and a count; the spread puts each of the rules' setups on one rod. Rods whose length sets their
 * depth (lead core, copper, a flat line) run where they run; the rest are set to the setup's depth, within reach.
 * How deep a length of line runs is threshold data the owner can change, not a number written here.
 */
export type RodType = "downrigger" | "diver" | "slide_diver" | "lead_core" | "copper" | "swr" | "torpedo" | "flat_line" | "inline_board" | "mast_board" | "bottom_bouncer";
/** What a setup is for (docs/LAKES-WALLEYE-SPEC.md, section 6). An angler can keep one default of each. */
export type SetupTarget = "salmon_trout" | "walleye";
export type BehindBoard = "flat" | "snap_weight" | "diving_weight" | "jet_diver" | "leadcore_segment";
export type BoardSide = "port" | "starboard" | "either";
export interface RodRow {
  rod_type: RodType; count: number;
  line_type?: "wire" | "braid" | null; diver_size?: "standard" | "magnum" | null; diver_position?: "low" | "high" | null; lead_ft?: number | null;
  leadcore_colors?: number | null; copper_ft?: number | null; on_board?: boolean | null; runs_sliders?: boolean | null; has_probe?: boolean | null;
  weight_oz?: number | null; line_out_ft?: number | null;
  /** A board rod: what runs behind the board, and the side of the boat it goes out on. */
  behind_board?: BehindBoard | null; side?: BoardSide | null;
}

/** Shown first, then under More. Thumper rods and weighted steel are left out on purpose. */
export const ROD_TYPES: readonly RodType[] = ["downrigger", "diver", "lead_core", "copper"];
export const MORE_ROD_TYPES: readonly RodType[] = ["slide_diver", "swr", "torpedo", "flat_line"];
/** A walleye setup's list: the salmon types it shares keep their details. */
export const WALLEYE_ROD_TYPES: readonly RodType[] = ["inline_board", "diver", "downrigger"];
export const WALLEYE_MORE_ROD_TYPES: readonly RodType[] = ["mast_board", "bottom_bouncer", "flat_line"];
export const rodTypesFor = (target: SetupTarget): { first: readonly RodType[]; more: readonly RodType[] } =>
  (target === "walleye" ? { first: WALLEYE_ROD_TYPES, more: WALLEYE_MORE_ROD_TYPES } : { first: ROD_TYPES, more: MORE_ROD_TYPES });
export const BEHIND_BOARD: readonly { value: BehindBoard; label: string }[] = [
  { value: "flat", label: "Flat line" }, { value: "snap_weight", label: "Snap weight" }, { value: "diving_weight", label: "Diving weight" },
  { value: "jet_diver", label: "Jet Diver" }, { value: "leadcore_segment", label: "Lead core segment" },
];
export const BOARD_SIDES: readonly { value: BoardSide; label: string }[] = [{ value: "either", label: "Either" }, { value: "port", label: "Port" }, { value: "starboard", label: "Starboard" }];
export const LEADCORE_COLORS = [2, 3, 5, 7, 10] as const;
export const SWR_COLORS = [2, 3, 5] as const;
export const COPPER_FT = [100, 150, 200, 250, 300, 400, 450] as const;
/**
 * Not a limit an angler meets: a boat runs as many rods as it has, and the rules plan a line for each. This is only
 * the most a setup's count may say, so that a mistyped or made-up number is refused before it is stored or planned.
 */
export const MAX_RODS = 99;

const TYPE_NAME: Record<RodType, string> = {
  downrigger: "Downrigger", diver: "Diver", slide_diver: "Slide diver", lead_core: "Lead core", copper: "Copper", swr: "Secret weapon rig", torpedo: "Torpedo or weighted braid", flat_line: "Flat line",
  inline_board: "Inline board rod", mast_board: "Mast or big board line", bottom_bouncer: "Bottom bouncer rod",
};
export const rodTypeName = (t: RodType) => TYPE_NAME[t];

/** A new row of one rod with every detail at its default. Torpedo has no defaults yet (owner to supply): its weight and line out stay empty. */
export function rodWithDefaults(rod_type: RodType): RodRow {
  switch (rod_type) {
    case "downrigger": return { rod_type, count: 1, runs_sliders: false, has_probe: false };
    case "diver": return { rod_type, count: 1, line_type: "wire", diver_size: "standard", diver_position: "low" };
    case "slide_diver": return { rod_type, count: 1, line_type: "braid", diver_size: "standard", diver_position: "high", lead_ft: 20 };
    case "lead_core": return { rod_type, count: 1, leadcore_colors: 10, on_board: true };
    case "copper": return { rod_type, count: 1, copper_ft: 300, on_board: true };
    case "swr": return { rod_type, count: 1, leadcore_colors: 3 };
    case "torpedo": return { rod_type, count: 1, weight_oz: null, line_out_ft: null };
    case "flat_line": return { rod_type, count: 1, on_board: false };
    case "inline_board": case "mast_board": return { rod_type, count: 1, behind_board: "flat", side: "either" };
    // No default weight yet (owner to supply): it stays empty.
    case "bottom_bouncer": return { rod_type, count: 1, weight_oz: null };
  }
}

/** Which row a rod belongs to: lead core and copper by length, divers by line, size and position, the rest by type. */
export function rodKey(r: RodRow): string {
  switch (r.rod_type) {
    case "diver": case "slide_diver": return `${r.rod_type}:${r.line_type}:${r.diver_size}:${r.diver_position}${r.rod_type === "slide_diver" ? `:${r.lead_ft}` : ""}`;
    case "lead_core": case "swr": return `${r.rod_type}:${r.leadcore_colors}`;
    case "copper": return `copper:${r.copper_ft}`;
    case "inline_board": case "mast_board": return `${r.rod_type}:${r.behind_board ?? "flat"}:${r.behind_board === "snap_weight" ? r.weight_oz ?? "" : r.behind_board === "leadcore_segment" ? r.leadcore_colors ?? "" : ""}:${r.side ?? "either"}`;
    case "bottom_bouncer": return `bottom_bouncer:${r.weight_oz ?? ""}`;
    default: return r.rod_type;
  }
}

const diverWords = (r: RodRow) => `${r.diver_size === "magnum" ? "magnum " : ""}${r.diver_position ?? "low"} ${r.line_type ?? "wire"}`;
/** "flat line", "2 oz snap weight", "3 color lead core": what a board rod runs behind the board, with its size when one is set. */
function behindWords(r: RodRow): string {
  switch (r.behind_board ?? "flat") {
    case "snap_weight": return `${r.weight_oz ? `${r.weight_oz} oz ` : ""}snap weight`;
    case "diving_weight": return "diving weight";
    case "jet_diver": return "Jet Diver";
    case "leadcore_segment": return r.leadcore_colors ? `${r.leadcore_colors} color lead core` : "lead core segment";
    case "flat": return "flat line";
  }
}
const sideWords = (r: RodRow) => (r.side === "port" || r.side === "starboard" ? `, ${r.side} side` : "");
/** "Downrigger", "Low wire diver", "Lead core, 3 color", "Copper, 300 ft". */
export function rodLabel(r: RodRow): string {
  switch (r.rod_type) {
    case "diver": { const w = diverWords(r); return `${w[0]!.toUpperCase()}${w.slice(1)} diver`; }
    case "slide_diver": return `Slide diver, ${diverWords(r)}, ${r.lead_ft ?? 20} ft lead`;
    case "lead_core": return `Lead core, ${r.leadcore_colors} color`;
    case "copper": return `Copper, ${r.copper_ft} ft`;
    case "swr": return `Secret weapon rig, ${r.leadcore_colors} color`;
    case "inline_board": return `Inline board, ${behindWords(r)}${sideWords(r)}`;
    case "mast_board": return `Mast or big board line, ${behindWords(r)}${sideWords(r)}`;
    case "bottom_bouncer": return r.weight_oz ? `Bottom bouncer, ${r.weight_oz} oz` : "Bottom bouncer";
    default: return TYPE_NAME[r.rod_type];
  }
}

export const totalRods = (rows: readonly RodRow[]) => rows.reduce((s, r) => s + Math.max(0, r.count), 0);
// Salmon rows keep the order they have always had; a walleye setup's board rods come first and its More types last.
const ORDER: RodType[] = ["inline_board", ...ROD_TYPES, ...MORE_ROD_TYPES.filter((t) => t !== "flat_line"), "mast_board", "bottom_bouncer", "flat_line"];
const sorted = (rows: RodRow[]) => rows.map((r, i) => ({ r, i })).sort((a, b) => ORDER.indexOf(a.r.rod_type) - ORDER.indexOf(b.r.rod_type) || a.i - b.i).map((x) => x.r);
/** Merges rows that have become the same row, adding their counts, and drops rows at zero. */
function tidy(rows: RodRow[]): RodRow[] {
  const by = new Map<string, RodRow>();
  for (const r of rows) {
    if (r.count <= 0) continue;
    const k = rodKey(r), had = by.get(k);
    by.set(k, had ? { ...had, count: had.count + r.count } : r);
  }
  return sorted([...by.values()]);
}
/** Adds a rod: to its row if it has one, otherwise as a new row. */
export const addRod = (rows: readonly RodRow[], rod: RodRow): RodRow[] => tidy([...rows, rod]);
/** Sets a row's count. Zero takes the row away. */
export const setRodCount = (rows: readonly RodRow[], key: string, count: number): RodRow[] => tidy(rows.map((r) => (rodKey(r) === key ? { ...r, count: Math.max(0, Math.round(count)) } : r)));
/** Changes a row's details. If that makes it another row, the two become one. */
export const updateRod = (rows: readonly RodRow[], key: string, change: Partial<RodRow>): RodRow[] => tidy(rows.map((r) => (rodKey(r) === key ? { ...r, ...change, rod_type: r.rod_type } : r)));

/** "Use a typical boat": 2 downriggers, 2 low wire divers, 2 high braid divers, a 10-color lead core and a 300 ft copper. */
export const TYPICAL_BOAT: readonly RodRow[] = [
  { ...rodWithDefaults("downrigger"), count: 2 },
  { ...rodWithDefaults("diver"), count: 2 },
  { ...rodWithDefaults("diver"), count: 2, line_type: "braid", diver_position: "high" },
  { ...rodWithDefaults("lead_core") },
  { ...rodWithDefaults("copper") },
];

/** "Use a typical walleye boat": four inline board rods, two with snap weights and two flat, and two diver rods. A starting value. */
export const TYPICAL_WALLEYE_BOAT: readonly RodRow[] = [
  { ...rodWithDefaults("inline_board"), count: 2, behind_board: "snap_weight" },
  { ...rodWithDefaults("inline_board"), count: 2 },
  { ...rodWithDefaults("diver"), count: 2 },
];
export const typicalBoatFor = (target: SetupTarget): readonly RodRow[] => (target === "walleye" ? TYPICAL_WALLEYE_BOAT : TYPICAL_BOAT);

const SHORT: Record<RodType, (r: RodRow) => string> = {
  downrigger: () => "rigger",
  diver: (r) => (r.line_type === "wire" && r.diver_position !== "high" && r.diver_size !== "magnum" ? "diver" : `${diverWords(r)} diver`),
  slide_diver: () => "slide diver", lead_core: (r) => `lead core ${r.leadcore_colors}`, copper: (r) => `copper ${r.copper_ft}`,
  swr: (r) => `SWR ${r.leadcore_colors}`, torpedo: () => "torpedo", flat_line: () => "flat line",
  inline_board: () => "board", mast_board: () => "mast line", bottom_bouncer: () => "bouncer",
};
const cap = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
/** One name a rod, for a trip's lines: one rod is its name; two are port and starboard; more are numbered after those. */
export function rodLineNames(rows: readonly RodRow[]): string[] {
  return rows.flatMap((r) => {
    const s = SHORT[r.rod_type](r);
    if (r.count <= 1) return [cap(s)];
    return Array.from({ length: r.count }, (_, i) => (i === 0 ? `Port ${s}` : i === 1 ? `Starboard ${s}` : `${cap(s)} #${i + 1}`));
  });
}

export interface SpreadLine {
  /** The rod's row, as the list names it. */
  rod: string; rod_type: RodType;
  /** The rules' setup this rod runs. */
  setup_rank: number;
  /** Where the lure runs, in feet. */
  depth_ft: number;
  /** True when the rod's length sets the depth, not the angler. */
  fixed: boolean;
  /** Said when a fixed rod runs outside its setup's depth. */
  note: string | null;
  /** A board line's place across the spread: the shallowest runs outside, the deepest inside. Only on board lines. */
  board_position?: "outside" | "middle" | "inside" | null;
  /** The side of the boat a board line goes out on. Only on a walleye spread's board lines. */
  side?: "port" | "starboard" | null;
  /** How this rod gets the lure down (docs/LAKES-WALLEYE-SPEC.md, section 7). Only on a walleye spread. The rod has no lead of its own: that comes from the angler's depths. */
  delivery?: Delivery | null;
  /** Feet of line out that put this lure at this depth before, from the angler's own depths. Null when none is known. */
  lead?: { feet_out: number; depth_ft: number; label: string } | null;
}

type Method = (typeof DELIVERY_METHODS)[number];
const BEHIND: Record<BehindBoard, Method> = { flat: "flat_line", snap_weight: "snap_weight", diving_weight: "inline_weight", jet_diver: "mini_diver", leadcore_segment: "lead_core" };
const BY_ROD: Partial<Record<RodType, Method>> = { downrigger: "downrigger", diver: "mini_diver", flat_line: "flat_line", bottom_bouncer: "bottom_bouncer", lead_core: "lead_core" };
const isBoard = (r: Pick<RodRow, "rod_type">) => r.rod_type === "inline_board" || r.rod_type === "mast_board";
/** The method a rod delivers its lure by; null for a salmon rod with no walleye method (a copper, a slide diver). */
export function deliveryMethodOf(rod: Pick<RodRow, "rod_type" | "behind_board">): Method | null {
  return isBoard(rod) ? BEHIND[rod.behind_board ?? "flat"] : BY_ROD[rod.rod_type] ?? null;
}
/** The board a rod's line runs off. */
export const deliveryBoardOf = (rod: Pick<RodRow, "rod_type">): "none" | "inline" | "mast" => (rod.rod_type === "inline_board" ? "inline" : rod.rod_type === "mast_board" ? "mast" : "none");

/**
 * A rod's delivery record: its method, the weight, lead core or diver the rod's own row names, and its board. Null
 * for a rod with no walleye method. The feet of line out are not the rod's to say, so the lead is left empty.
 */
export function rodDelivery(row: RodRow, position: SpreadLine["board_position"] = null): Delivery | null {
  const delivery_method = deliveryMethodOf(row);
  if (!delivery_method) return null;
  const weighted = delivery_method === "snap_weight" || delivery_method === "bottom_bouncer";
  return {
    delivery_method, lead_ft: null,
    weight_oz: weighted ? row.weight_oz ?? null : null,
    leadcore_colors: delivery_method === "lead_core" ? row.leadcore_colors ?? null : null,
    diver_model: isBoard(row) && row.behind_board === "jet_diver" ? "Jet Diver" : null,
    diver_setting: null, board: deliveryBoardOf(row), board_position: position ?? null,
  };
}

/** How deep a rod's lure runs when its length sets it, and how deep the adjustable ones reach. */
function reach(r: RodRow, t: ThresholdMap): { fixed: number } | { min: number; max: number } | null {
  const n = (name: string, fallback: number) => readThreshold(t, name) ?? fallback;
  const perColor = n("leadcore_ft_per_color", 5);
  switch (r.rod_type) {
    case "lead_core": return { fixed: Math.round((r.leadcore_colors ?? 10) * perColor) };
    case "copper": return { fixed: Math.round(((r.copper_ft ?? 300) / 100) * n("copper_ft_per_100ft", 20)) };
    case "flat_line": return { fixed: n("flat_line_depth_ft", 5) };
    case "swr": { const lead = Math.round((r.leadcore_colors ?? 3) * perColor); return { min: lead, max: n("downrigger_max_ft", 150) + lead }; }
    case "downrigger": return { min: 0, max: n("downrigger_max_ft", 150) };
    case "diver": case "slide_diver": return { min: 0, max: n("diver_max_ft", 80) + (r.diver_size === "magnum" ? n("diver_magnum_extra_ft", 20) : 0) };
    case "torpedo": return { min: 0, max: n("torpedo_max_ft", 50) };
    // A board line is let out to the depth the rules ask for; buildSpread staggers them. How much line that takes comes from dive depths (lakes spec, 7).
    case "inline_board": case "mast_board": return null;
    // A bottom bouncer runs on the bottom, which the rules do not place yet; it takes no line.
    case "bottom_bouncer": return null;
  }
}

/**
 * Puts each setup on one rod. Fixed rods go first, each to the setup whose depth is nearest where it runs; then the
 * adjustable rods, the one that reaches deepest first, take the remaining setups deepest first and are set to the
 * middle of the setup's depth, within their reach. There is one line a setup: spare rods stay off.
 *
 * A walleye spread also says how each rod gets the lure down, and puts each board line on a side of the boat: a rod
 * keeps the side it was given, and the rest go out on the side with fewer lines, port first. On each side the
 * shallowest line runs outside and the deepest inside. A salmon spread is what it was.
 */
export function buildSpread(setups: readonly Setup[], rows: readonly RodRow[], t: ThresholdMap, target: SetupTarget = "salmon_trout"): SpreadLine[] {
  const mid = (s: Setup) => (s.depth_ft.min + s.depth_ft.max) / 2;
  const rods = rows.flatMap((r) => { const at = reach(r, t); return at ? Array.from({ length: Math.max(0, r.count) }, () => ({ row: r, reach: at })) : []; });
  const open = [...setups];
  const lines = new Map<number, SpreadLine>();
  rods.forEach((rod, i) => {
    if (!("fixed" in rod.reach) || !open.length) return;
    const depth = rod.reach.fixed;
    const pick = open.reduce((a, b) => (Math.abs(mid(b) - depth) < Math.abs(mid(a) - depth) ? b : a));
    open.splice(open.indexOf(pick), 1);
    const note = depth < pick.depth_ft.min ? "Runs above the setup's depth." : depth > pick.depth_ft.max ? "Runs below the setup's depth." : null;
    lines.set(i, { rod: rodLabel(rod.row), rod_type: rod.row.rod_type, setup_rank: pick.rank, depth_ft: depth, fixed: true, note });
  });
  const adjustable = rods.map((rod, i) => ({ ...rod, i })).filter((rod): rod is typeof rod & { reach: { min: number; max: number } } => !("fixed" in rod.reach))
    .sort((a, b) => b.reach.max - a.reach.max || a.i - b.i);
  const deepFirst = [...open].sort((a, b) => mid(b) - mid(a) || a.rank - b.rank);
  adjustable.forEach((rod, k) => {
    const s = deepFirst[k];
    if (!s) return;
    const depth = Math.min(rod.reach.max, Math.max(rod.reach.min, Math.round(mid(s))));
    const note = depth < s.depth_ft.min ? "Runs above the setup's depth." : depth > s.depth_ft.max ? "Runs below the setup's depth." : null;
    lines.set(rod.i, { rod: rodLabel(rod.row), rod_type: rod.row.rod_type, setup_rank: s.rank, depth_ft: depth, fixed: false, note });
  });
  // Board lines take the setups left, in the rules' order, staggered across the setup's depth: the shallowest outside, the deepest inside.
  // One board line runs at the bottom of the range, which is where the fish are marking.
  const left = deepFirst.slice(adjustable.length).sort((a, b) => a.rank - b.rank);
  const boards = rows.flatMap((r) => (r.rod_type === "inline_board" || r.rod_type === "mast_board" ? Array.from({ length: Math.max(0, r.count) }, () => r) : [])).slice(0, left.length);
  const boardLines = boards.map((row, j): SpreadLine => {
    const s = left[j]!, n = boards.length;
    const depth = n === 1 ? s.depth_ft.max : Math.round(s.depth_ft.min + ((s.depth_ft.max - s.depth_ft.min) * j) / (n - 1));
    return { rod: rodLabel(row), rod_type: row.rod_type, setup_rank: s.rank, depth_ft: depth, fixed: false, note: null, board_position: n === 1 ? null : j === 0 ? "outside" : j === n - 1 ? "inside" : "middle" };
  });
  const placed = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([i, l]) => ({ line: l, row: rods[i]!.row }));
  if (target !== "walleye") return [...placed.map((p) => p.line), ...boardLines];
  // A walleye spread: each board line goes out on a side, and its place is its place on that side.
  const sides = { port: [] as number[], starboard: [] as number[] };
  boards.forEach((row, j) => { if (row.side === "port" || row.side === "starboard") sides[row.side].push(j); });
  boards.forEach((row, j) => { if (row.side !== "port" && row.side !== "starboard") sides[sides.starboard.length < sides.port.length ? "starboard" : "port"].push(j); });
  for (const side of ["port", "starboard"] as const) {
    const on = sides[side].sort((a, b) => a - b);
    on.forEach((j, k) => {
      const position = on.length === 1 ? null : k === 0 ? "outside" : k === on.length - 1 ? "inside" : "middle";
      boardLines[j] = { ...boardLines[j]!, side, board_position: position, delivery: rodDelivery(boards[j]!, position) };
    });
  }
  return [...placed.map((p) => ({ ...p.line, delivery: rodDelivery(p.row) })), ...boardLines];
}
