/**
 * The Iowa Environmental Mesonet's radar (docs/WEATHER-RADAR.md, 5): NOAA's live mosaic and the HRRR model's
 * simulated reflectivity, as 256px map tiles. Only the conditions job calls this; the phone loads its own tiles.
 *
 * Tiles arrive as RGBA pictures, so a pixel's strength is read back from its colour:
 * - Live radar (n0q) is drawn from a 256-colour palette where index i is (i - 1) / 2 - 32 dBZ and index 0 is nothing
 *   (src/lib/radar-palette.ts, which the phone uses too).
 * - The forecast (REFP) colours each precipitation type with its own ramp of 22 colours, one per 2.5 dBZ from 0,
 *   as the Mesonet's hrrr_ref2raster.py and pyIEM's radar_ptype() draw it. A colour gives the lower edge of its step.
 */
import sharp from "sharp";
import { fetchBytes, fetchText } from "../fetcher";
import { MESONET, LIVE_TIME_URL, TILE, stamp, tileUrl, type TileRef } from "@/lib/radar-tiles";

export { MESONET, TILE_BASE, LIVE_TIME_URL, liveLayer, tileUrl } from "@/lib/radar-tiles";
/** Zoom 7: about 0.9 km a pixel over the lake, finer than the model's 3 km grid. */
export const SAMPLE_ZOOM = 7;
/** The slider's forecast frames: every 30 minutes for 6 hours, then hourly to 18 hours (24 frames). */
export const FORECAST_MINUTES = [...Array.from({ length: 12 }, (_, i) => (i + 1) * 30), ...Array.from({ length: 12 }, (_, i) => 420 + i * 60)];

/** A live radar pixel's dBZ, or null for no return: the palette is shared with the phone (src/lib/radar-palette.ts). */
export { liveDbz } from "@/lib/radar-palette";

export type Precip = "rain" | "snow" | "frzr" | "icep";
const RAMPS: Record<Precip, string> = {
  rain: "eef8ea e5f5e0 d6efd0 c7e9c0 b4e1ad a0d99b 8ace88 73c476 5ab769 40aa5d 319a50 228a44 117b38 006c2c 005723 00441b ffe81a ffd710 ffc505 ffb700 ffab00 ffa000",
  snow: "b4dae6 99ccdd 81c0d5 66b3cc 4ea6c4 3399bb 1b8db3 0080aa 0073a2 006699 005a91 004d88 003f7f 003377 00266e 001a66 8d003b b80b4e d81b6a e53592 df66b0 cd8bc2",
  frzr: "ffeee6 fee6da fedecf fdd0bc fcc2aa fcb499 fca588 fc9576 fc8767 fb7858 fb694a f7593f f24734 ec382b de2b25 d11e1f c4161c b61319 a81016 940b13 7c0510 67000d",
  icep: "f8f6fa f3f1f7 eeecf4 e6e5f1 dedded d5d5e9 cacae3 bebfdd b4b4d7 a9a7cf 9e9ac8 9390c3 8885be 7e79b8 7669af 6e58a7 66499f 5e3a98 552a90 4e1c8a 460d83 3f007d",
};
const forecast = new Map<number, { type: Precip; dbz: number }>();
for (const type of Object.keys(RAMPS) as Precip[]) RAMPS[type].split(" ").forEach((hex, k) => forecast.set(parseInt(hex, 16), { type, dbz: k * 2.5 }));
/** A forecast pixel's precipitation type and dBZ, or null for none. */
export function forecastPixel(r: number, g: number, b: number): { type: Precip; dbz: number } | null {
  return forecast.get((r << 16) | (g << 8) | b) ?? null;
}

/** The forecast layer for one frame of one run. The run's own time, never the "latest" 0. */
export const forecastLayer = (run: Date, minutes: number) => `hrrr::REFP-F${String(minutes).padStart(4, "0")}-${stamp(run)}`;
export const RUN_URL = `${MESONET}/data/gis/images/4326/hrrr/refd_1080.json`;

const json = async (url: string, key: string) => {
  const res = await fetchText(url, { key, timeoutMs: 15_000 });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(res.body) as Record<string, unknown>;
};

/** The newest HRRR run with all 18 hours drawn, from the 1080-minute frame's own file. */
export async function fetchRun(): Promise<Date> {
  const body = await json(RUN_URL, "radar/run");
  const at = new Date(String(body.model_init_utc));
  if (Number.isNaN(at.getTime())) throw new Error("the run file has no model_init_utc");
  return at;
}

/** The newest live mosaic's time. */
export async function fetchLiveTime(): Promise<Date> {
  const body = await json(LIVE_TIME_URL, "radar/live");
  const at = new Date(String((body.meta as { valid?: string } | undefined)?.valid));
  if (Number.isNaN(at.getTime())) throw new Error("the live radar file has no valid time");
  return at;
}

/** One tile's pixels as RGBA, 256 × 256. `name` keeps the fixture key free of dates. */
export async function fetchTile(layer: string, name: string, t: TileRef): Promise<Uint8Array> {
  const res = await fetchBytes(tileUrl(layer, t), { key: `radar/${name}-${t.z}-${t.x}-${t.y}`, timeoutMs: 20_000, maxBytes: 500_000 });
  if (res.status !== 200 || !res.contentType.startsWith("image/png")) throw new Error(`tile ${name} ${t.z}/${t.x}/${t.y}: HTTP ${res.status}`);
  const { data, info } = await sharp(res.bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== TILE || info.height !== TILE) throw new Error(`tile ${name} is ${info.width} × ${info.height}`);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}
