/**
 * The Iowa Environmental Mesonet's radar (docs/WEATHER-RADAR.md, 5): NOAA's live mosaic and the HRRR model's
 * simulated reflectivity, as 256px map tiles. Only the conditions job calls this; the phone loads its own tiles.
 *
 * Tiles arrive as RGBA pictures, so a pixel's strength is read back from its colour:
 * - Live radar (n0q) is drawn from a 256-colour palette where index i is (i - 1) / 2 - 32 dBZ and index 0 is nothing.
 *   The palette is the Mesonet's own, copied from USCOMP/n0q_0.png.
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

const N0Q_PALETTE = "00000085718f85728f86738d87758b87768b887789897987897a878a7b858b7d848b7e848c7f828d81808d82808e837e8f847c8f857c90877b918879918979928b77938d759691539894579b975b9d9a60a09d64a3a068a5a36da8a671aaa976adac7ab0af7eb2b283b7b88cbabb90bdbe94bfc199c2c49dc4c7a2c7caa6cacdaaccd0afd2d4b4cfd2b4c9ccb4c6c9b4c3c7b4c0c4b4bdc1b4b9beb4b6bbb4b3b9b4b0b6b4adb3b4aab0b4a4abb4a0a8b49da5b49aa2b497a0b4949db4919ab4949bb59098b48c95b38892b2808cb07c89af7886ae7483ac7080ab6c7daa6779a96376a85f73a75b70a6576da44f67a24b64a14761a0435e9f415b9e4361a24568a6486faa4a76ae4d7db24f84b6518bbb5699c3599fc75ba6cb5eadcf60b4d462bbd865c2dc67c9e06ad0e46fd6e868d6d759d6b352d6a24bd69043d67e3cd66d35d65b11d51811d11710cd1710c81610c4160fbc150fb7140eb3140eaf130eab130da6120da2120d9e110c99110c95100c91100b880f0b840e0a800e0a7c0d0a770d09730c096f0c096b0b08660b08620a095e09327308467d085b88076f9207849d0698a806adb205c1bd05d6c704ead204ffe200ffd800ffd300ffce00ffc900ffc400ffc000ffbb00ffb600ffb100ffac00ffa700ffa200ff9900ff9400ff8f00ff8a00ff8500ff8000ff0000f80000f10000ea0000e30000d50000cd0000c60000bf0000b80000b10000aa0000a300009b00009400008d00007f0000780000710000fffffffff5ffffeaffffdfffffd4ffffc9ffffbeffffb3ffff9dffff92ffff75fffc6bfdf960faf656f7f34bf4f040f1ed36efea2bece720e9e10be3b200ffac00fca400f79b00f49300ef8800ea8300e87900e27200dd6900db05ecf005ebf005eaf005dde005dce005dbe005cdd005ccd004bdc004bcc004bbc004aeb004adb0049ea0049da0049ca0038e90038d90038c90037e80037d80036f70036e70036d70025f60025e60024f50024e50024d50023f40023e40023d40013030012f30012020011f20011e203a67b53a66b53a65b53a64b53a63b53a62b5";
const live = new Map<number, number>();
for (let i = 1; i < 256; i++) {
  const c = parseInt(N0Q_PALETTE.slice(i * 6, i * 6 + 6), 16);
  if (!live.has(c)) live.set(c, i);
}
/** A live radar pixel's dBZ, or null for no return. */
export function liveDbz(r: number, g: number, b: number): number | null {
  const i = live.get((r << 16) | (g << 8) | b);
  return i === undefined ? null : (i - 1) / 2 - 32;
}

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
