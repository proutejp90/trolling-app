/** Words and defaults for the trip screens. No React, so they can be tested alone. */
import type { Catalog } from "./log-store";
import type { LureType, Setup } from "./trip";

export const LURE_TYPES: { value: LureType; label: string }[] = [
  { value: "spoon", label: "Spoon" }, { value: "plug", label: "Plug" }, { value: "flasher_fly", label: "Flasher and fly" }, { value: "meat_rig", label: "Meat rig" },
];
export const LINE_NAMES = ["Port rigger", "Starboard rigger", "Port diver", "Starboard diver", "Port board", "Starboard board", "Center rigger", "Lead core"];
export const SPECIES = [{ value: "chinook", label: "Chinook" }, { value: "coho", label: "Coho" }, { value: "steelhead", label: "Steelhead" }, { value: "lake_trout", label: "Lake trout" }, { value: "brown_trout", label: "Brown trout" }, { value: "other", label: "Other" }];

/** Which catalog rows a setup-level lure type draws its lure from. A flasher and fly is an attractor with a fly. */
const CATALOG_TYPE: Record<LureType, string> = { spoon: "spoon", plug: "plug", flasher_fly: "fly", meat_rig: "meat_rig", crankbait: "crankbait", crawler_harness: "crawler_harness" };
export const luresFor = (catalog: Catalog | null, type: LureType) => (catalog?.lures ?? []).filter((l) => l.lure_type === CATALOG_TYPE[type]);
export const attractors = (catalog: Catalog | null) => (catalog?.lures ?? []).filter((l) => l.lure_type === "attractor");
export const takesAttractor = (type: LureType) => type === "flasher_fly" || type === "meat_rig";
const DEFAULT_LEADER: Record<LureType, number | null> = { spoon: null, plug: null, flasher_fly: 24, meat_rig: 48, crankbait: null, crawler_harness: null };

/** The setup a line's form opens with: its own last setup, else the last on any line, else a plain spoon. */
export function defaultSetup(own: Setup | null, others: (Setup | null)[]): Setup {
  const from = own ?? others.find((s): s is Setup => s !== null) ?? null;
  if (from) return { ...from, recommendation_id: null };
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
  const type = LURE_TYPES.find((t) => t.value === setup.lure_type)!.label;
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
