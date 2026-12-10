/** Words and defaults for the trip screens. No React, so they can be tested alone. */
import type { Catalog } from "./log-store";
import type { SetupTarget } from "@recommender/engine";
import type { LureType, Setup } from "./trip";

export const LURE_TYPES: { value: LureType; label: string }[] = [
  { value: "spoon", label: "Spoon" }, { value: "plug", label: "Plug" }, { value: "flasher_fly", label: "Flasher and fly" }, { value: "meat_rig", label: "Meat rig" },
];
/** What a walleye trip's line can carry (docs/LAKES-WALLEYE-SPEC.md, 5). */
export const WALLEYE_LURE_TYPES: { value: LureType; label: string }[] = [
  { value: "crankbait", label: "Crankbait" }, { value: "crawler_harness", label: "Crawler harness" }, { value: "spoon", label: "Spoon" },
];
const TYPE_LABEL: Record<LureType, string> = { spoon: "Spoon", plug: "Plug", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", crankbait: "Crankbait", crawler_harness: "Crawler harness" };
export const lureTypesFor = (target: SetupTarget) => (target === "walleye" ? WALLEYE_LURE_TYPES : LURE_TYPES);
export const LINE_NAMES = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Port board", "Starboard board", "Center rigger", "Lead core"];
export const WALLEYE_SPECIES = [{ value: "walleye", label: "Walleye" }, { value: "other", label: "Other" }];
/** The fish a catch can be on a trip. A walleye trip offers walleye and Other: no other fish is named until the owner lists them. */
export const speciesFor = (target: SetupTarget) => (target === "walleye" ? WALLEYE_SPECIES : SPECIES);

/** What a trip is for: walleye when its port is one of the catalog's walleye ports, salmon and trout otherwise. */
export const tripTarget = (catalog: Catalog | null, port: string | null | undefined): SetupTarget => (port && catalog?.walleye?.ports.includes(port) ? "walleye" : "salmon_trout");
/** The catalog a trip's pickers read: a walleye trip gets the walleye lures in place of the salmon and trout ones. */
export const catalogFor = (catalog: Catalog | null, target: SetupTarget): Catalog | null => (catalog && target === "walleye" ? { ...catalog, lures: catalog.walleye?.lures ?? [] } : catalog);

export const SPECIES = [{ value: "chinook", label: "Chinook" }, { value: "coho", label: "Coho" }, { value: "steelhead", label: "Steelhead" }, { value: "lake_trout", label: "Lake trout" }, { value: "brown_trout", label: "Brown trout" }, { value: "other", label: "Other" }];

/** Which catalog rows a setup-level lure type draws its lure from. A flasher and fly is an attractor with a fly. */
const CATALOG_TYPE: Record<LureType, string> = { spoon: "spoon", plug: "plug", flasher_fly: "fly", meat_rig: "meat_rig", crankbait: "crankbait", crawler_harness: "crawler_harness" };
export const luresFor = (catalog: Catalog | null, type: LureType) => (catalog?.lures ?? []).filter((l) => l.lure_type === CATALOG_TYPE[type]);
export const attractors = (catalog: Catalog | null) => (catalog?.lures ?? []).filter((l) => l.lure_type === "attractor");
export const takesAttractor = (type: LureType) => type === "flasher_fly" || type === "meat_rig";
const DEFAULT_LEADER: Record<LureType, number | null> = { spoon: null, plug: null, flasher_fly: 24, meat_rig: 48, crankbait: null, crawler_harness: null };

/**
 * The setup a line's form opens with: its own last setup, else the last on any line, else a plain spoon. A walleye
 * trip opens on a crankbait with no depth yet (0 stands for "not typed": the form asks for it), at the middle of the
 * spec's 1.0 to 3.0 mph until the phone gives the boat's own speed.
 */
export function defaultSetup(own: Setup | null, others: (Setup | null)[], target: SetupTarget = "salmon_trout"): Setup {
  const from = own ?? others.find((s): s is Setup => s !== null) ?? null;
  if (from) return { ...from, recommendation_id: null, ...(from.ticked_bottom ? { ticked_bottom: false } : {}) };
  if (target === "walleye") return { lure_type: "crankbait", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 0, speed_mph: 2 };
  return { lure_type: "spoon", lure_id: null, finish_id: null, attractor_id: null, attractor_finish_id: null, leader_in: null, lure_depth_ft: 50, speed_mph: 2.4 };
}

/** Switching lure type clears what no longer applies and gives flies and meat rigs a leader to start from. */
export function withType(setup: Setup, type: LureType): Setup {
  if (type === setup.lure_type) return setup;
  const keepAttractor = takesAttractor(type) && takesAttractor(setup.lure_type);
  return {
    ...setup, lure_type: type, lure_id: null, finish_id: null, lure_name_text: null, lure_size_text: null, lure_color_text: null,
    attractor_id: keepAttractor ? setup.attractor_id : null, attractor_finish_id: keepAttractor ? setup.attractor_finish_id : null,
    leader_in: takesAttractor(type) ? (keepAttractor && setup.leader_in ? setup.leader_in : DEFAULT_LEADER[type]) : null,
  };
}

/** "Spoon · Magnum spoon, Green glow" for a line's row. */
export function setupLine(setup: Setup, catalog: Catalog | null): string {
  const type = TYPE_LABEL[setup.lure_type] ?? "Lure";
  const lure = catalog?.lures.find((l) => l.id === setup.lure_id);
  const finish = lure?.finishes.find((f) => f.id === setup.finish_id);
  // The catalog's own name already says what the lure is, so the type is not repeated in front of it.
  if (lure) return [lure.name, finish?.name].filter(Boolean).join(", ");
  // A lure typed because the catalog lacks it reads in the angler's own words.
  if (setup.lure_name_text) return `${type} · ${[setup.lure_name_text, setup.lure_size_text, setup.lure_color_text].filter(Boolean).join(", ")}`;
  return type;
}
export const depthAndSpeed = (setup: Setup) => `${setup.lure_depth_ft} ft down, ${setup.speed_mph.toFixed(1)} mph`;

/** "42 min" or "1 h 05 min" since a pass went down. */
export function downFor(startedAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** Speed over ground from the phone, in mph, when it is a believable trolling speed. */
export function trollingSpeed(metersPerSecond: number | null | undefined): number | null {
  if (metersPerSecond === null || metersPerSecond === undefined || Number.isNaN(metersPerSecond)) return null;
  const mph = Math.round(metersPerSecond * 2.23694 * 10) / 10;
  return mph >= 1 && mph <= 4.5 ? mph : null;
}

/** How a walleye line gets down, as the form names each method (docs/LAKES-WALLEYE-SPEC.md, 7). */
export const DELIVERY_OPTIONS: { id: NonNullable<Setup["delivery_method"]>; name: string }[] = [
  { id: "flat_line", name: "Flat line" }, { id: "snap_weight", name: "Snap weight" }, { id: "inline_weight", name: "Inline weight" }, { id: "bottom_bouncer", name: "Bottom bouncer" },
  { id: "lead_core", name: "Lead core" }, { id: "mini_diver", name: "Diver" }, { id: "downrigger", name: "Downrigger" },
];
export const BOARD_OPTIONS: { value: NonNullable<Setup["board"]>; label: string }[] = [{ value: "none", label: "No board" }, { value: "inline", label: "Inline board" }, { value: "mast", label: "Mast or big board" }];
export const PLACE_OPTIONS: { value: NonNullable<Setup["board_position"]>; label: string }[] = [{ value: "outside", label: "Outside" }, { value: "middle", label: "Middle" }, { value: "inside", label: "Inside" }];
const takesWeight = (m: Setup["delivery_method"]) => m === "snap_weight" || m === "inline_weight" || m === "bottom_bouncer";
export const deliveryAsks = (m: Setup["delivery_method"]) => ({ weight: takesWeight(m), colors: m === "lead_core", diver: m === "mini_diver" });

/** Choosing how a line gets down clears the fields that go with another method, and a board's place when there is no board. */
export function withDelivery(setup: Setup, change: Partial<Pick<Setup, "delivery_method" | "board">>): Setup {
  const next = { ...setup, ...change }, asks = deliveryAsks(next.delivery_method);
  return {
    ...next, weight_oz: asks.weight ? next.weight_oz ?? null : null, leadcore_colors: asks.colors ? next.leadcore_colors ?? null : null,
    diver_model: asks.diver ? next.diver_model ?? null : null, diver_setting: asks.diver ? next.diver_setting ?? null : null,
    board_position: next.board && next.board !== "none" ? next.board_position ?? null : null,
  };
}

/** A line's delivery in a few words for its row: "2 oz snap weight, 40 ft out, inline board, outside". Null with none recorded. */
export function deliveryLine(setup: Setup): string | null {
  if (!setup.delivery_method) return null;
  const n = (v: number) => String(Math.round(v * 10) / 10);
  const name = DELIVERY_OPTIONS.find((o) => o.id === setup.delivery_method)?.name ?? "Flat line";
  const how = takesWeight(setup.delivery_method) && setup.weight_oz ? `${n(setup.weight_oz)} oz ${name.toLowerCase()}`
    : setup.delivery_method === "lead_core" && setup.leadcore_colors ? `${n(setup.leadcore_colors)} colors lead core`
    : setup.delivery_method === "mini_diver" && setup.diver_model ? setup.diver_model : name;
  const board = setup.board && setup.board !== "none" ? `${setup.board === "inline" ? "inline board" : "mast board"}${setup.board_position ? `, ${setup.board_position}` : ""}` : null;
  return [how, setup.lead_ft ? `${n(setup.lead_ft)} ft out` : null, board].filter(Boolean).join(", ");
}

/** A rod's row on the trip screen (docs/TRIP-LINES-FIRST.md, 3 and 9): the lure and colour, how a walleye rod gets down, and the depth when one is known. */
export const rowSetup = (setup: Setup, catalog: Catalog | null): string =>
  [setupLine(setup, catalog), deliveryLine(setup), setup.lure_depth_ft > 0 ? `${setup.lure_depth_ft} ft` : null].filter(Boolean).join(" · ");
