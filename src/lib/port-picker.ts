/**
 * The port picker's arithmetic (docs/LAKES-WALLEYE-SPEC.md, section 2). The port decides the lake: there is no lake
 * mode. With ports on one lake only there are no tabs, and the picker is the one the app has always had.
 */
import { distanceMi } from "../../seed/geo";
export { distanceMi };

export interface PickerLake { id: string; name: string }
export interface PickerPort { name: string; state: string; lat: number; lon: number; lake: string; basin: string | null; target_species: string[]; sort_north_south: number | null }

/** A port from a list that carries no lake is a Lake Michigan salmon and trout port. */
export function pickerPort<P extends { name: string; state: string; lat: number; lon: number; lake?: string; basin?: string | null; target_species?: string[]; sort_north_south?: number | null }>(p: P): P & PickerPort {
  return { ...p, lake: p.lake ?? "michigan", basin: p.basin ?? null, target_species: p.target_species ?? ["chinook", "brown_trout", "lake_trout"], sort_north_south: p.sort_north_south ?? null };
}

const BASINS: Record<string, string> = {
  saginaw_inner: "Saginaw Bay, inner", saginaw_outer: "Saginaw Bay, outer", huron_main: "Main lake",
  erie_west: "Western Basin", erie_central: "Central Basin", erie_east: "Eastern Basin",
};

/** A lake's ports are on it; a port from before lakes existed is on Lake Michigan. */
export const lakeOf = (ports: readonly PickerPort[], name: string | null): string => ports.find((p) => p.name === name)?.lake ?? "michigan";

/** The tab row: one tab per lake that has a port, in the lakes' order. Empty when fewer than two lakes have one. */
export function lakeTabs(lakes: readonly PickerLake[], ports: readonly PickerPort[]): { id: string; label: string; name: string }[] {
  const tabs = lakes.filter((l) => ports.some((p) => p.lake === l.id)).map((l) => ({ id: l.id, label: l.name.replace(/^Lake /, ""), name: l.name }));
  return tabs.length > 1 ? tabs : [];
}

const northFirst = (a: PickerPort, b: PickerPort) =>
  a.sort_north_south !== null && b.sort_north_south !== null ? a.sort_north_south - b.sort_north_south
    : a.sort_north_south !== null ? -1 : b.sort_north_south !== null ? 1 : b.lat - a.lat;

/** One lake's ports, north to south, under basin headings where the lake has basins. */
export function portsOnLake<P extends PickerPort>(ports: readonly P[], lake: string): { basin: string | null; heading: string | null; ports: P[] }[] {
  const groups: { basin: string | null; heading: string | null; ports: P[] }[] = [];
  for (const p of ports.filter((x) => x.lake === lake).sort(northFirst)) {
    let g = groups.find((x) => x.basin === p.basin);
    if (!g) { g = { basin: p.basin, heading: p.basin ? BASINS[p.basin] ?? null : null, ports: [] }; groups.push(g); }
    g.ports.push(p);
  }
  return groups;
}

const FISH: [string, string[]][] = [["walleye", ["walleye"]], ["salmon", ["chinook", "coho"]], ["trout", ["brown_trout", "lake_trout", "steelhead"]]];
const fishWords = (species: readonly string[]) => {
  const groups = species.flatMap((s) => FISH.find(([, members]) => members.includes(s))?.[0] ?? []);
  const said = FISH.map(([word]) => word).filter((w) => groups.includes(w)).sort((a, b) => groups.indexOf(a) - groups.indexOf(b));
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}` : said[0] ?? "";
};
/** The quiet line under a port's name: the fish it is fished for. */
export function speciesLine(species: readonly string[]): string {
  const words = fishWords(species);
  return words ? words[0]!.toUpperCase() + words.slice(1) : "";
}

const lakeName = (lakes: readonly PickerLake[], id: string) => lakes.find((l) => l.id === id)?.name ?? "";

/** The closest ports across every lake, each with its lake's name. */
export function nearMe<P extends PickerPort>(ports: readonly P[], here: { lat: number; lon: number }, lakes: readonly PickerLake[], count = 3): { port: P; lake: string; miles: number }[] {
  return ports.map((port) => ({ port, lake: lakeName(lakes, port.lake), miles: distanceMi(here.lat, here.lon, port.lat, port.lon) })).sort((a, b) => a.miles - b.miles).slice(0, count);
}

/** Search covers every lake and labels each result with its lake. */
export function searchPorts<P extends PickerPort>(ports: readonly P[], query: string, lakes: readonly PickerLake[]): { port: P; lake: string }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ports.filter((p) => p.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).map((port) => ({ port, lake: lakeName(lakes, port.lake) }));
}

/** What the toast says when a port on another lake is chosen; null within a lake, or when there was no lake before. */
export function switchToast(from: string | null, to: PickerPort, lakes: readonly PickerLake[]): string | null {
  if (!from || from === to.lake) return null;
  const fish = fishWords(to.target_species);
  return `Now showing ${lakeName(lakes, to.lake)}${fish ? `, ${fish}` : ""}.`;
}

/** The port last used on each lake. The same object comes back when nothing changed. */
export function rememberPort(last: Readonly<Record<string, string>>, port: PickerPort): Record<string, string> {
  return last[port.lake] === port.name ? (last as Record<string, string>) : { ...last, [port.lake]: port.name };
}
