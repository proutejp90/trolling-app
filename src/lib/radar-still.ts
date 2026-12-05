/**
 * The radar card's still (docs/WEATHER-RADAR.md, 3): a frame centred on the port, with the radar tiles that show in
 * it and the lake's shore drawn in the same pixels. Zoom 9 makes the 360px frame about 50 miles across, enough to show
 * the 25 miles the storm check looks.
 */
import { LAKE_OUTLINE } from "./lake-outline";
import { unproject } from "./lake-map";
import { TILE, worldPx } from "./radar-tiles";

export interface StillTile { z: number; x: number; y: number; left: number; top: number }

export function stillFrame(lat: number, lon: number, { width, height, z }: { width: number; height: number; z: number }) {
  const c = worldPx(lat, lon, z);
  const x0 = c.x - width / 2, y0 = c.y - height / 2;
  const tiles: StillTile[] = [];
  for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + height - 1) / TILE); ty++)
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + width - 1) / TILE); tx++)
      tiles.push({ z, x: tx, y: ty, left: Math.round(tx * TILE - x0), top: Math.round(ty * TILE - y0) });
  // The board's outline, taken back to latitude and longitude, then into this frame.
  const lake = LAKE_OUTLINE.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, bx: string, by: string) => {
    const g = unproject(Number(bx), Number(by));
    const p = worldPx(g.lat, g.lon, z);
    return `${(p.x - x0).toFixed(1)} ${(p.y - y0).toFixed(1)}`;
  });
  return { port: { x: width / 2, y: height / 2 }, tiles, lake };
}
