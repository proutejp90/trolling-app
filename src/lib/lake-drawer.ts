/**
 * The lake rows' arithmetic (docs/LAKE-DRAWER.md, revised): one row a lake with where it goes, and the lake's small
 * shape. The port still decides the lake: a row only ever leads to a port.
 */
import { speciesLine, type PickerPort } from "./port-picker";

export interface DrawerRow { id: string; name: string; fish: string; current: boolean; goTo: string | null }

const FISH_ORDER = ["walleye", "chinook", "coho", "brown_trout", "lake_trout", "steelhead"];
/** The fish fished for anywhere on the lake, in the picker's words, walleye then salmon then trout. */
const lakeFish = (ports: readonly PickerPort[], lake: string) =>
  speciesLine(FISH_ORDER.filter((s) => ports.some((p) => p.lake === lake && p.target_species.includes(s))));

/** Each lake with a port, in the tabs' order. The current lake goes to the current port; another to the port last used there, if it's still listed. */
export function drawerRows(tabs: readonly { id: string; name: string }[], ports: readonly PickerPort[], currentPort: string | null, last: Readonly<Record<string, string>>): DrawerRow[] {
  const here = ports.find((p) => p.name === currentPort)?.lake ?? null;
  return tabs.map(({ id, name }) => {
    const current = id === here;
    const remembered = last[id];
    const goTo = current ? currentPort : remembered && ports.some((p) => p.lake === id && p.name === remembered) ? remembered : null;
    return { id, name, fish: lakeFish(ports, id), current, goTo };
  });
}

/** The lake's shore fitted into a w by h box with 2px to spare, as an SVG path. Islands are left out at this size. */
export function thumbPath(rings: readonly (readonly [number, number])[][], w: number, h: number): string {
  const shore = rings[0];
  if (!shore?.length) return "";
  const lons = shore.map((p) => p[0]), lats = shore.map((p) => p[1]);
  const west = Math.min(...lons), east = Math.max(...lons), south = Math.min(...lats), north = Math.max(...lats);
  const cos = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const pad = 2, k = Math.min((w - 2 * pad) / ((east - west) * cos || 1), (h - 2 * pad) / (north - south || 1));
  const left = (w - (east - west) * cos * k) / 2, top = (h - (north - south) * k) / 2;
  const step = Math.max(1, Math.floor(shore.length / 120));
  const pts = shore.filter((_, i) => i % step === 0).map(([lon, lat]) => `${(left + (lon - west) * cos * k).toFixed(1)} ${(top + (north - lat) * k).toFixed(1)}`);
  return `M${pts.join(" L")} Z`;
}
