/**
 * My boat (docs/MY-BOAT.md, section 3): the arithmetic behind the page. The rods on the boat are every row across its
 * setups; a setup runs some of them. Pure, so the screen stays thin.
 */
import { BEHIND_BOARD, MORE_ROD_TYPES, rodKey, rodLineNames, ROD_TYPES, rodWithDefaults, type RodRow, type RodType } from "@recommender/engine";
import type { Boat, BoatSetup } from "./boat";

// Salmon rows in the order they have always had; a walleye setup's board rods first and its More types last.
const ORDER: readonly RodType[] = ["inline_board", ...ROD_TYPES, ...MORE_ROD_TYPES.filter((t) => t !== "flat_line"), "mast_board", "bottom_bouncer", "flat_line"];

/** Every row across the boat's setups, once a `rodKey`, at the largest count any setup gives it, in the rod types' order. */
export function boatRows(boat: Pick<Boat, "setups">): RodRow[] {
  const by = new Map<string, RodRow>();
  for (const s of boat.setups) for (const r of s.rods) {
    const k = rodKey(r), had = by.get(k);
    if (!had || r.count > had.count) by.set(k, had ? { ...had, count: r.count } : r);
  }
  // Map keeps first-seen order; a stable sort by type keeps it within a type.
  return [...by.values()].sort((a, b) => ORDER.indexOf(a.rod_type) - ORDER.indexOf(b.rod_type));
}

/** How many of a row the setup runs: 0 when it runs none. */
export const inSetup = (setup: Pick<BoatSetup, "rods"> | null | undefined, key: string): number => setup?.rods.find((r) => rodKey(r) === key)?.count ?? 0;

const DETAILS = ["line_type", "diver_size", "diver_position", "lead_ft", "leadcore_colors", "copper_ft", "on_board", "runs_sliders", "has_probe", "weight_oz", "line_out_ft", "behind_board", "side"] as const;
/** Yours when any detail differs from the type's defaults; a missing detail counts as its default. */
export function isYours(row: RodRow): boolean {
  const def = rodWithDefaults(row.rod_type);
  return DETAILS.some((f) => (row[f] ?? def[f] ?? null) !== (def[f] ?? null));
}
/** The row's details put back to the type's defaults, keeping its count. */
export const backToDefault = (row: RodRow): RodRow => ({ ...rodWithDefaults(row.rod_type), count: row.count });

/** People × lines per angler. */
export const rodsAllowed = (people: number | null | undefined, perAngler: number): number => Math.max(1, people ?? 1) * perAngler;
/** How many rods on are past the limit, or 0. */
export const overBy = (on: number, allowed: number): number => Math.max(0, on - allowed);

const PLURAL: Record<RodType, [string, string]> = {
  downrigger: ["Downrigger", "Downriggers"], diver: ["diver", "divers"], slide_diver: ["Slide diver", "Slide divers"], lead_core: ["Lead core", "Lead cores"],
  copper: ["Copper", "Coppers"], swr: ["Secret weapon rig", "Secret weapon rigs"], torpedo: ["Torpedo", "Torpedoes"], flat_line: ["Flat line", "Flat lines"],
  inline_board: ["Inline board rod", "Inline board rods"], mast_board: ["Mast or big board line", "Mast or big board lines"], bottom_bouncer: ["Bottom bouncer rod", "Bottom bouncer rods"],
};
/** The card's name: "Downriggers", "Low divers", "Copper". */
export function rowTitle(row: RodRow): string {
  const [one, many] = PLURAL[row.rod_type];
  const word = row.count > 1 ? many : one;
  return row.rod_type === "diver" ? `${row.diver_position === "high" ? "High" : "Low"} ${word}` : word;
}
const cap = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const board = (r: RodRow) => (r.on_board ? " · on a board" : "");
/** The card's line under its name: "Wire · standard · low", "300 ft · on a board". */
export function rowDetails(row: RodRow): string {
  const r = { ...rodWithDefaults(row.rod_type), ...Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined && v !== null)) } as RodRow;
  switch (r.rod_type) {
    case "downrigger": {
      const bits = [r.runs_sliders ? "sliders" : null, r.has_probe ? "probe on one" : null].filter(Boolean) as string[];
      return bits.length ? cap(bits.join(" · ")) : "Ball depth set on each pass";
    }
    case "diver": case "slide_diver": {
      const w = `${cap(r.line_type ?? "wire")} · ${r.diver_size ?? "standard"} · ${r.diver_position ?? "low"}`;
      return r.rod_type === "slide_diver" ? `${w} · ${r.lead_ft ?? 20} ft lead` : w;
    }
    case "lead_core": return `${r.leadcore_colors} colors${board(r)}`;
    case "copper": return `${r.copper_ft} ft${board(r)}`;
    case "swr": return `${r.leadcore_colors} colors off the rigger`;
    case "torpedo": {
      const bits = [r.weight_oz != null ? `${r.weight_oz} oz` : null, r.line_out_ft != null ? `${r.line_out_ft} ft out` : null].filter(Boolean);
      return bits.length ? bits.join(" · ") : "Set to the depth it needs";
    }
    case "flat_line": return r.on_board ? "On a board" : "Not on a board";
    case "inline_board": case "mast_board": {
      const behind = r.behind_board ?? "flat", name = BEHIND_BOARD.find((b) => b.value === behind)!.label;
      const size = behind === "snap_weight" && r.weight_oz ? `${r.weight_oz} oz ${name.toLowerCase()}` : behind === "leadcore_segment" && r.leadcore_colors ? `${r.leadcore_colors} color lead core` : name;
      return `${size} · ${r.side ?? "either"} side`;
    }
    case "bottom_bouncer": return r.weight_oz != null ? `${r.weight_oz} oz` : "Weight not set";
  }
}
/** One name a tile, as a trip names its lines: two are port and starboard, more are numbered. */
export const tileNames = (row: RodRow): string[] => rodLineNames([row]);

/** What a tile says inside its card, which already names the type: "Port", "Starboard", "#3"; one rod keeps its short name. */
export function tileLabel(name: string, count: number): string {
  if (count <= 1) return name;
  const m = /^(Port|Starboard) /.exec(name);
  return m ? m[1]! : (/#\d+$/.exec(name)?.[0] ?? name);
}

/** The quick sheet's head: "Both sides", "All 3", or the one line's name. */
export const countWords = (row: RodRow): string => (row.count === 2 ? "Both sides" : row.count > 2 ? `All ${row.count}` : tileNames(row)[0]!);

/** Types with details that change trip to trip, which the quick sheet shows. The rest open More settings. */
export const QUICK: readonly RodType[] = ["diver", "slide_diver", "copper", "lead_core", "swr"];

/** Changes a row's details in every setup that has it, so it stays one row across the boat. */
export function changeEverywhere(boat: Boat, key: string, change: Partial<RodRow>, update: (rows: readonly RodRow[], key: string, change: Partial<RodRow>) => RodRow[]): Boat {
  return { ...boat, setups: boat.setups.map((s) => (s.rods.some((r) => rodKey(r) === key) ? { ...s, rods: update(s.rods, key, change) } : s)) };
}
