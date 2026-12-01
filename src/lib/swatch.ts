/**
 * A drawn swatch for a lure with no photo: what its colorway record says, turned into a picture.
 *
 * The colors here depict physical lures (red, chartreuse, chrome). They are data about the
 * catalog, not part of the interface's own palette, which is why they are not Meridian tokens.
 * They are written as hsl so the same values read in both themes; the swatch always sits on a
 * bordered tile so white and black stay visible.
 */
export interface Look { base_color: string | null; secondary_color: string | null; marking: string | null; finish_types: string[] }

const LURE_COLORS: Record<string, string> = {
  red: "hsl(2 78% 48%)", orange: "hsl(24 92% 52%)", yellow: "hsl(50 95% 55%)", chartreuse: "hsl(72 88% 52%)", green: "hsl(140 62% 36%)",
  blue: "hsl(214 78% 46%)", purple: "hsl(274 52% 46%)", pink: "hsl(332 82% 64%)", white: "hsl(0 0% 96%)", black: "hsl(0 0% 12%)",
  silver: "hsl(210 10% 74%)", gold: "hsl(44 70% 52%)", copper: "hsl(20 58% 46%)", brown: "hsl(28 42% 30%)",
};
const UNKNOWN = "hsl(0 0% 60%)";
/** Glow and UV are drawn as a ring around the lure. They are also always said in words beside it. */
const RINGS: Record<string, string> = { glow: "hsl(96 80% 62%)", uv: "hsl(266 80% 66%)" };
const MARKINGS = ["ladder", "lightning", "spatter", "dots", "stripe", "scale", "head"];

export interface SwatchParts { body: string; back: string | null; marking: string | null; ring: "glow" | "uv" | null; ringColor: string | null; ink: string; known: boolean }

export function swatchParts(look: Look): SwatchParts {
  const body = (look.base_color && LURE_COLORS[look.base_color]) || UNKNOWN;
  const ring = look.finish_types.includes("glow") ? "glow" as const : look.finish_types.includes("uv") ? "uv" as const : null;
  return {
    body, back: look.secondary_color ? LURE_COLORS[look.secondary_color] ?? null : null,
    marking: look.marking && MARKINGS.includes(look.marking) ? look.marking : null,
    ring, ringColor: ring ? RINGS[ring]! : null,
    // Markings are drawn dark on a light lure and light on a dark one.
    ink: look.base_color === "black" || look.base_color === "blue" || look.base_color === "purple" || look.base_color === "green" ? LURE_COLORS.white! : LURE_COLORS.black!,
    known: Boolean(look.base_color && LURE_COLORS[look.base_color]),
  };
}

/** What the swatch shows, in words, for anyone who cannot see it. It always says it is drawn, so it is never taken for a photo. */
export function swatchLabel(look: Look): string {
  if (!look.base_color) return "Drawn swatch: color not known";
  const finishes = look.finish_types.filter((f) => f !== "paint");
  return `Drawn swatch: ${[
    look.secondary_color ? `${look.base_color} with a ${look.secondary_color} back` : look.base_color,
    ...finishes,
    ...(look.marking && look.marking !== "none" ? [`${look.marking} marking`] : []),
  ].join(", ")}`;
}

/** A colorway's colours in plain words, for the enlarged picture: "White, with pink. Glow. Dots marking." */
export function lookWords(look: Look): string {
  if (!look.base_color) return "Colour not confirmed yet.";
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  const finishes = look.finish_types.filter((f) => f !== "paint").map((f) => (f === "uv" ? "UV" : cap(f)));
  return [
    look.secondary_color ? `${cap(look.base_color)}, with ${look.secondary_color}.` : `${cap(look.base_color)}.`,
    ...finishes.map((f) => `${f}.`),
    ...(look.marking && look.marking !== "none" ? [`${cap(look.marking)} marking.`] : []),
  ].join(" ");
}

/**
 * A lure's colours as chips for the picture sheet: the base colour, then the second colour, each with the
 * colour it is drawn in. Glow and UV are not here: they are finishes, and the sheet shows them as their own chips.
 * Empty when the colour isn't confirmed.
 */
export function lookChips(look: Look): { label: string; color: string }[] {
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  return [look.base_color, look.secondary_color]
    .filter((c): c is string => Boolean(c))
    .map((c) => ({ label: cap(c), color: LURE_COLORS[c] ?? UNKNOWN }));
}
