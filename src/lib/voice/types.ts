/**
 * What a spoken sentence is understood as (docs/VOICE-AND-RECAP.md, "Output schema from the model"). The phone's
 * parser and the model on the server both produce this shape, and the same steps apply it to the trip.
 */
export const INTENTS = ["fish_on", "outcome", "set_line", "change_line", "pull_line", "probe_speed", "probe_temp", "note", "correct"] as const;
export type Intent = (typeof INTENTS)[number];

export const SAID_METHODS = ["flat_line", "snap_weight", "inline_weight", "bottom_bouncer", "lead_core", "mini_diver"] as const;
export type SaidMethod = (typeof SAID_METHODS)[number];
/**
 * How the rig was let out, as said. On a walleye trip (docs/LAKES-WALLEYE-SPEC.md, 12) a sentence can also name a
 * weight in ounces and what gets the lure down ("two ounce snap weight"); those two are never set on a salmon trip.
 */
export interface RigSetting { back_ft: number | null; diver_setting: number | null; copper_ft: number | null; leadcore_colors: number | null; weight_oz?: number | null; method?: SaidMethod | null }
export type VoiceTarget = "salmon_trout" | "walleye";

export interface VoiceAction {
  intent: Intent;
  line?: string | null;
  lure_text?: string | null;
  lure_id?: string | null;
  depth_ft?: number | null;
  setting?: RigSetting | null;
  speed_mph?: number | null;
  temp_f?: number | null;
  species?: string | null;
  weight_lb?: number | null;
  landed?: boolean | null;
  note?: string | null;
}

/** A field the parser could not settle: the angler picks one of the options, and nothing is saved until they do. */
export interface Unsure { action: number; field: "line"; options: string[] }

export interface Parsed {
  actions: VoiceAction[];
  unsure: Unsure[];
  /** Words the phone could not place, kept whole for the model. Null when everything was placed. */
  rest: string | null;
}

/** Spoken species words, mapped to the log's species. */
export const SPECIES_WORDS: [RegExp, string][] = [
  [/\b(kings?|chinooks?|chinook salmon|king salmon)\b/, "chinook"],
  [/\b(coho|cohos|silvers?)\b/, "coho"],
  [/\b(steelheads?|steelies?|rainbows?)\b/, "steelhead"],
  [/\b(lake trout|lakers?)\b/, "lake_trout"],
  [/\b(brown trout|browns?)\b/, "brown_trout"],
  [/\b(atlantics?|atlantic salmon)\b/, "atlantic_salmon"],
  [/\b(pinks?|pink salmon)\b/, "pink_salmon"],
];
/** On a walleye trip the only fish the phone names is walleye; any other fish said goes to the model, and from there to a note. */
export const WALLEYE_SPECIES_WORDS: [RegExp, string][] = [[/\b(walleyes?)\b/, "walleye"]];
export const speciesIn = (text: string, target: VoiceTarget = "salmon_trout"): string | null => (target === "walleye" ? WALLEYE_SPECIES_WORDS : SPECIES_WORDS).find(([re]) => re.test(text))?.[1] ?? null;
