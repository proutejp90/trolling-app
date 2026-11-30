/**
 * The words the color-name parser knows. Plain data, so the owner can extend a list without
 * touching the parser. Longer phrases are tried before shorter ones.
 */
export interface FinishWord { words: string; finish?: string; strength?: "super" | "double"; texture?: string; /** The word also belongs to the pattern's name, as "Hot" does in "Hot Dolphin". */ keep?: boolean }

export const EDITIONS: { prefix: string; edition: "exclusive" | "custom" | "limited" }[] = [
  { prefix: "exclusive color", edition: "exclusive" }, { prefix: "custom color", edition: "custom" }, { prefix: "limited edition", edition: "limited" },
];
export const BACKS = ["silver", "gold", "copper", "white", "orange", "pink"] as const;
/** A hammered blade is named with its metal in front: "Silver Hammered". */
export const HAMMERED_METALS = ["silver", "gold", "copper"] as const;

export const FINISH_WORDS: FinishWord[] = [
  { words: "super glow", finish: "glow", strength: "super" }, { words: "double glow", finish: "glow", strength: "double" },
  { words: "glow", finish: "glow" }, { words: "glo", finish: "glow" }, { words: "everglo", finish: "glow" },
  { words: "super uv", finish: "uv", strength: "super" }, { words: "double uv", finish: "uv", strength: "double" },
  { words: "uv", finish: "uv" }, { words: "xuv", finish: "uv" },
  { words: "chrome", finish: "chrome" },
  { words: "super pearl", finish: "pearl" }, { words: "pearl", finish: "pearl" },
  { words: "holo", finish: "holographic" }, { words: "holographic", finish: "holographic" },
  { words: "hammered", finish: "hammered" },
  { words: "fluor", finish: "fluorescent" }, { words: "fluorescent", finish: "fluorescent" }, { words: "hot", finish: "fluorescent", keep: true },
  { words: "crush", texture: "crush" }, { words: "crushed", texture: "crush" },
];

export const MARKING_WORDS: { words: string; marking: "ladder" | "lightning" | "spatter" | "dots" | "stripe" | "scale" | "head" }[] = [
  { words: "black ladder", marking: "ladder" }, { words: "ladderback", marking: "ladder" }, { words: "ladder back", marking: "ladder" }, { words: "ladder", marking: "ladder" },
  { words: "lightning", marking: "lightning" },
  { words: "spatter back", marking: "spatter" }, { words: "splatter back", marking: "spatter" }, { words: "spatter", marking: "spatter" }, { words: "splatter", marking: "spatter" },
  { words: "dots", marking: "dots" }, { words: "dotted", marking: "dots" }, { words: "dot", marking: "dots" },
  { words: "stripe", marking: "stripe" }, { words: "striped", marking: "stripe" },
];

export const FAMILIES = ["Dolphin", "Alewife", "Goby", "Icicle", "Jeans", "Hulk", "Flounder", "Frog"] as const;

/** The base colors the rules can reason about. */
export const BASE_COLORS = ["red", "orange", "yellow", "chartreuse", "green", "blue", "purple", "pink", "white", "black", "silver", "gold", "copper", "brown"] as const;
