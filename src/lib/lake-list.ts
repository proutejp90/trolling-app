/**
 * The lake map's List view (docs/LAKE-LIST.md, the owner's board "Lake map · List view, redesigned"): the order the
 * ports are shown in, the lake's ranges, the one line over the strip and each row's sources. Pure arithmetic on what
 * /api/lake already returns; nothing new is fetched for it.
 */
import type { PortSnapshot } from "@/server/lake";

export type ListPort = Pick<PortSnapshot, "name" | "surface_f" | "surface_source" | "wind_mph" | "wind_from" | "wind_source" | "break_ft">;
export type ListSort = "north" | "warm" | "calm";
export const SORTS: { key: ListSort; label: string }[] = [
  { key: "north", label: "North to south" },
  { key: "warm", label: "Warmest" },
  { key: "calm", label: "Calmest" },
];

/** North to south is the server's order. The others keep it for ties, and put ports with no reading last. */
export function sortPorts<T extends ListPort>(ports: readonly T[], by: ListSort): T[] {
  const order = ports.map((p, i) => ({ p, i }));
  if (by === "north") return order.map((o) => o.p);
  const key = (p: T) => (by === "warm" ? (p.surface_f === null ? null : -p.surface_f) : p.wind_mph);
  return order.sort((a, b) => {
    const x = key(a.p), y = key(b.p);
    if (x === null || y === null) return x === y ? a.i - b.i : x === null ? 1 : -1;
    return x - y || a.i - b.i;
  }).map((o) => o.p);
}

type Range = { min: number; max: number };
const range = (vals: number[]): Range | null => (vals.length ? { min: Math.round(Math.min(...vals)), max: Math.round(Math.max(...vals)) } : null);

/** The lake's lowest and highest surface and wind, and the break's range, or "mixed" when no port has a break. */
export function lakeRanges(ports: readonly ListPort[]): { surface: Range | null; wind: Range | null; break: Range | "mixed" } {
  const breaks = ports.flatMap((p) => (p.break_ft ? [p.break_ft.min, p.break_ft.max] : []));
  return {
    surface: range(ports.flatMap((p) => (p.surface_f === null ? [] : [p.surface_f]))),
    wind: range(ports.flatMap((p) => (p.wind_mph === null ? [] : [p.wind_mph]))),
    break: range(breaks) ?? "mixed",
  };
}

/** One plain line over the strip, built from the numbers alone: the warmest water and the lightest wind. */
export function glanceLine(ports: readonly ListPort[]): string | null {
  const warm = ports.filter((p) => p.surface_f !== null), calm = ports.filter((p) => p.wind_mph !== null);
  const parts: string[] = [];
  if (warm.length > 1) parts.push(`warmest water at ${sortPorts(warm, "warm")[0]!.name}`);
  if (calm.length > 1) parts.push(`lightest wind at ${sortPorts(calm, "calm")[0]!.name}`);
  if (!parts.length) return null;
  const s = parts.join(", ");
  return `${s[0]!.toUpperCase()}${s.slice(1)}.`;
}

/** Where a row's water and wind came from, in words. */
export function sourceLine(p: ListPort): string {
  const bits = [
    p.surface_f !== null && p.surface_source ? `water ${p.surface_source === "Measured" ? "measured" : "modeled"}` : null,
    p.wind_mph !== null && p.wind_source ? `wind ${p.wind_source === "Measured" ? "measured" : "forecast"}` : null,
  ].filter((b): b is string => b !== null);
  if (!bits.length) return "No readings yet";
  // Both measured reads shorter as one phrase.
  if (bits.length === 2 && bits[0] === "water measured" && bits[1] === "wind measured") return "Water and wind measured";
  const s = bits.join(" · ");
  return `${s[0]!.toUpperCase()}${s.slice(1)}`;
}

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** A compass point's bearing in degrees, or null for anything that is not one of the sixteen points. */
export function compassDeg(from: string | null): number | null {
  const i = from ? POINTS.indexOf(from.toUpperCase()) : -1;
  return i < 0 ? null : i * 22.5;
}
