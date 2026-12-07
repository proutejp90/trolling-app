/**
 * The angler's boat (docs/SETUP-FLOW-SPEC.md): default port, preferred targets, people fishing, and named setups of
 * rods. Kept on the device under one key before sign-in, on the account after. Pure, so the phone, the server and
 * the tests share it.
 */
import { MAX_RODS, totalRods, type RodRow, type SetupTarget } from "@recommender/engine";
import { z } from "zod";
import type { Target } from "./target";

export type Pref = "salmon" | "steelhead" | "brown_trout" | "lake_trout";
export const PREFS: readonly { value: Pref; label: string }[] = [
  { value: "salmon", label: "Salmon" }, { value: "steelhead", label: "Steelhead" }, { value: "brown_trout", label: "Brown trout" }, { value: "lake_trout", label: "Lake trout" },
];

export const rodInput = z.object({
  rod_type: z.enum(["downrigger", "diver", "slide_diver", "lead_core", "copper", "swr", "torpedo", "flat_line", "inline_board", "mast_board", "bottom_bouncer"]),
  count: z.number().int().min(1).max(MAX_RODS),
  line_type: z.enum(["wire", "braid"]).nullish(), diver_size: z.enum(["standard", "magnum"]).nullish(), diver_position: z.enum(["low", "high"]).nullish(),
  lead_ft: z.number().min(0).max(200).nullish(),
  leadcore_colors: z.union([z.literal(2), z.literal(3), z.literal(5), z.literal(7), z.literal(10)]).nullish(),
  copper_ft: z.union([z.literal(100), z.literal(150), z.literal(200), z.literal(250), z.literal(300), z.literal(400), z.literal(450)]).nullish(),
  on_board: z.boolean().nullish(), runs_sliders: z.boolean().nullish(), has_probe: z.boolean().nullish(),
  weight_oz: z.number().min(0).max(64).nullish(), line_out_ft: z.number().min(0).max(1000).nullish(),
  behind_board: z.enum(["flat", "snap_weight", "diving_weight", "jet_diver", "leadcore_segment"]).nullish(), side: z.enum(["port", "starboard", "either"]).nullish(),
}).strict();
/** The rod types a walleye setup alone may hold (docs/LAKES-WALLEYE-SPEC.md, section 6). */
const WALLEYE_ONLY = new Set(["inline_board", "mast_board", "bottom_bouncer"]);
export const setupInput = z.object({
  id: z.string().uuid().nullable().default(null),
  name: z.string().trim().min(1).max(40),
  is_default: z.boolean().default(false),
  people_fishing: z.number().int().min(1).max(6).nullable().default(null),
  /** What the setup is for. A setup saved before walleye is a salmon and trout setup. */
  target: z.enum(["salmon_trout", "walleye"]).default("salmon_trout"),
  rods: z.array(rodInput).max(20).refine((rows) => totalRods(rows as RodRow[]) <= MAX_RODS, `At most ${MAX_RODS} rods.`),
}).strict().refine((s) => s.target === "walleye" || !s.rods.some((r) => WALLEYE_ONLY.has(r.rod_type)), "Board rods and bottom bouncers belong to a walleye setup.");
export const boatInput = z.object({
  default_port: z.string().min(1).max(80).nullable().default(null),
  preferred_targets: z.array(z.enum(["salmon", "steelhead", "brown_trout", "lake_trout"])).max(4).default([]),
  people_fishing: z.number().int().min(1).max(6).nullable().default(null),
  setup_completed_at: z.string().datetime({ offset: true }).nullable().default(null),
  setup_skipped_steps: z.array(z.number().int().min(1).max(4)).max(4).default([]),
  setups: z.array(setupInput).max(10).default([]),
}).strict();
export type BoatSetup = Omit<z.infer<typeof setupInput>, "rods" | "target"> & { rods: RodRow[]; target?: SetupTarget };
/** A setup with no target named is a salmon and trout setup. */
export const targetOf = (s: Pick<BoatSetup, "target">): SetupTarget => s.target ?? "salmon_trout";
export type Boat = Omit<z.infer<typeof boatInput>, "setups"> & { setups: BoatSetup[] };

export const emptyBoat = (): Boat => ({ default_port: null, preferred_targets: [], people_fishing: null, setup_completed_at: null, setup_skipped_steps: [], setups: [] });
/** An account or device with anything set up. */
export const hasBoat = (b: Boat | null | undefined) => Boolean(b && (b.default_port || b.preferred_targets.length || b.setups.length || b.setup_completed_at || b.people_fishing));
/** The boat's setups for one target, in the boat's order. */
export const setupsFor = (b: Boat | null | undefined, target: SetupTarget = "salmon_trout"): BoatSetup[] => (b?.setups ?? []).filter((s) => targetOf(s) === target);
/** The setup a recommendation and a new trip start from: that target's default, else its first. An angler keeps one default for each target. */
export function defaultSetupOf(b: Boat | null | undefined, target: SetupTarget = "salmon_trout"): BoatSetup | null {
  const mine = setupsFor(b, target);
  return mine.find((s) => s.is_default) ?? mine[0] ?? null;
}
/** Makes one setup its target's default; the other target's default is left alone. */
export function makeDefault(b: Boat, index: number): Boat {
  const at = b.setups[index];
  if (!at) return b;
  return { ...b, setups: b.setups.map((s, i) => (targetOf(s) === targetOf(at) ? { ...s, is_default: i === index } : s)) };
}
/** Takes a setup away; if it was its target's default, that target's first setup becomes the default. */
export function removeSetup(b: Boat, index: number): Boat {
  const gone = b.setups[index], rest = b.setups.filter((_, i) => i !== index);
  if (!gone?.is_default) return { ...b, setups: rest };
  const heir = rest.findIndex((s) => targetOf(s) === targetOf(gone));
  return { ...b, setups: rest.map((s, i) => (i === heir ? { ...s, is_default: true } : s)) };
}
/** The setup target a port is fished for: walleye where the port's fish are walleye, salmon and trout everywhere else. */
export const setupTargetFor = (targetSpecies: readonly string[] | null | undefined): SetupTarget => (targetSpecies?.includes("walleye") ? "walleye" : "salmon_trout");

// ---- On the device ----

export const BOAT_KEY = "tern.setup";
export interface DeviceBoat {
  boat: Boat;
  /** Setup has been offered on this device; it is not offered again. */
  offered: boolean;
  /** Made before sign-in and not yet written to an account. */
  pending: boolean;
  /** The home screen's "Save your setup" line was dismissed. */
  save_line_dismissed: boolean;
}
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const deviceInput = z.object({ boat: boatInput, offered: z.boolean().default(true), pending: z.boolean().default(false), save_line_dismissed: z.boolean().default(false) });
export function readDeviceBoat(store: Store): DeviceBoat | null {
  try {
    const parsed = deviceInput.safeParse(JSON.parse(store.getItem(BOAT_KEY) ?? "null"));
    return parsed.success ? (parsed.data as DeviceBoat) : null;
  } catch { return null; }
}
export function writeDeviceBoat(store: Store, value: DeviceBoat): void {
  try { store.setItem(BOAT_KEY, JSON.stringify(value)); } catch { /* kept for this page only */ }
}
export function clearDeviceBoat(store: Store): void {
  try { store.removeItem(BOAT_KEY); } catch { /* nothing kept */ }
}

/** The setup, packed into the sign-in link (base64url JSON), so opening it on another device brings it along. */
export function encodeSetupParam(b: Boat): string {
  const bytes = new TextEncoder().encode(JSON.stringify(boatInput.parse(b)));
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decodeSetupParam(param: string): Boat | null {
  try {
    const bin = atob(param.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = boatInput.safeParse(JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))));
    return parsed.success ? (parsed.data as Boat) : null;
  } catch { return null; }
}

// ---- Signing in ----

const same = (a: Boat, b: Boat) => JSON.stringify(boatInput.parse(a)) === JSON.stringify(boatInput.parse(b));
/** The account's setup wins when it has one, and the angler is told in one line if the device's differed. Otherwise the device's is written. */
export function mergeAtSignIn(device: Boat | null, account: Boat): { use: Boat; write: boolean; told: string | null } {
  if (hasBoat(account) || !device || !hasBoat(device)) {
    return { use: account, write: false, told: device && hasBoat(device) && hasBoat(account) && !same(device, account) ? "Your account's setup is used. The one made on this phone was set aside." : null };
  }
  return { use: device, write: true, told: null };
}

// ---- Targets and ports ----

const RUNNABLE: Record<string, { pref: Pref; target: Target } | undefined> = {
  Chinook: { pref: "salmon", target: "chinook" }, Coho: { pref: "salmon", target: "chinook" },
  "Brown trout": { pref: "brown_trout", target: "brown_trout" }, "Lake trout": { pref: "lake_trout", target: "lake_trout" },
};
/**
 * The first of the season's fish the angler switched on and the app has rules for. Salmon runs the Chinook and
 * cold-water rules; steelhead has no rules of its own yet. Null leaves the choice to the season, as today.
 */
export function preferredTarget(seasonTargets: readonly string[], prefs: readonly Pref[]): Target | null {
  for (const name of seasonTargets) {
    const r = RUNNABLE[name];
    if (r && prefs.includes(r.pref)) return r.target;
  }
  return null;
}

/** The port nearest a position. The position is used for this and kept nowhere. */
export function nearestPort<P extends { name: string; lat: number; lon: number }>(ports: readonly P[], at: { lat: number; lon: number }): string | null {
  const d = (p: P) => (p.lat - at.lat) ** 2 + ((p.lon - at.lon) * Math.cos((at.lat * Math.PI) / 180)) ** 2;
  return ports.length ? ports.reduce((a, b) => (d(b) < d(a) ? b : a)).name : null;
}

const PREF_OF: Record<string, Pref> = { Chinook: "salmon", Coho: "salmon", Steelhead: "steelhead", "Brown trout": "brown_trout", "Lake trout": "lake_trout" };
/** The season's fish as preferences: what step 3 switches on to start. */
export function seasonPrefs(seasonTargets: readonly string[]): Pref[] {
  return PREFS.map((p) => p.value).filter((v) => seasonTargets.some((t) => PREF_OF[t] === v));
}
