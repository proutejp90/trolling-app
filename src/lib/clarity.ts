/**
 * Water clarity as the angler enters it (docs/LAKES-WALLEYE-SPEC.md, section 8): one tap, Clear, Stained or Muddy. The
 * rules call the third one murky, and that is the value kept, sent and stored on every lake; a walleye port says
 * "Muddy" and a salmon and trout port keeps the word it has always used, "Murky". With no answer the rules use their
 * pick for all conditions and say the clarity is unknown.
 */
import type { SetupTarget } from "@recommender/engine";

export type Clarity = "clear" | "stained" | "murky" | "unknown";
const VALUES: Clarity[] = ["clear", "stained", "murky", "unknown"];
const NAMES: Record<Clarity, string> = { clear: "Clear", stained: "Stained", murky: "Murky", unknown: "Not sure" };

const isClarity = (v: unknown): v is Clarity => typeof v === "string" && (VALUES as string[]).includes(v);

/** An answer in the port's own words, or null when the value is not a clarity. */
export function clarityName(value: unknown, target: SetupTarget = "salmon_trout"): string | null {
  if (!isClarity(value)) return null;
  return value === "murky" && target === "walleye" ? "Muddy" : NAMES[value];
}

/** The choices for a port, by what it is fished for. */
export function clarityOptions(target: SetupTarget = "salmon_trout"): { value: Clarity; label: string }[] {
  return VALUES.map((value) => ({ value, label: clarityName(value, target)! }));
}

/** Where a port's last answer is kept on the phone. */
export const clarityKey = (port: string) => `clarity:${port}`;

/** What to keep for an answer given at `at`: nothing for Not sure, so the next visit asks again. */
export function clarityToKeep(value: Clarity, at: string): string | null {
  return value === "unknown" ? null : JSON.stringify({ value, at });
}

/** A kept answer read back: only a real clarity with the time it was given. The server decides whether it is still recent. */
export function clarityAnswer(raw: string | null | undefined): { value: Exclude<Clarity, "unknown">; at: string } | null {
  try {
    const saved = JSON.parse(raw ?? "null") as { value?: unknown; at?: unknown } | null;
    if (!saved || typeof saved !== "object" || !isClarity(saved.value) || saved.value === "unknown" || typeof saved.at !== "string" || !saved.at) return null;
    return { value: saved.value, at: saved.at };
  } catch { return null; }
}
