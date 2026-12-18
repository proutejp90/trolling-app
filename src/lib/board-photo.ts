/**
 * A board photo on the phone (docs/PORT-BOARD.md, 3): read its capture time, crop it, shrink it to 1600 px on the
 * long side and re-draw it as a JPEG under 400 KB. Re-drawing through a canvas drops every embedded tag, location
 * included, before the photo leaves the phone. The server re-encodes it again and doesn't trust this step.
 */
import { exifTakenAt } from "./board";

export const MAX_SIDE = 1600;
export const TARGET_BYTES = 400 * 1024;
export const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45];

export interface Crop { x: number; y: number; w: number; h: number }
export type Ratio = "free" | "4:3" | "1:1" | "3:4";
export const RATIOS: { key: Ratio; label: string; value: number | null }[] = [
  { key: "free", label: "Free", value: null }, { key: "4:3", label: "4:3", value: 4 / 3 }, { key: "1:1", label: "1:1", value: 1 }, { key: "3:4", label: "3:4", value: 3 / 4 },
];

/** The size to draw at: the crop scaled down so its long side is at most MAX_SIDE, never up. */
export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/**
 * The crop for a ratio, zoom and pan over an image of size (iw, ih). Zoom 1 is the largest crop of that ratio that
 * fits; pan runs -1 to 1 across the room left on each axis. With "free", zoom 1 is the whole picture.
 */
export function cropFor(iw: number, ih: number, ratio: number | null, zoom: number, panX: number, panY: number): Crop {
  const r = ratio ?? iw / ih;
  let w = iw, h = iw / r;
  if (h > ih) { h = ih; w = ih * r; }
  const z = Math.max(1, Math.min(4, zoom));
  w /= z; h /= z;
  const roomX = iw - w, roomY = ih - h;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: Math.round((roomX / 2) * (1 + clamp(panX))), y: Math.round((roomY / 2) * (1 + clamp(panY))), w: Math.round(w), h: Math.round(h) };
}

/** A capture time read as local wall time on this phone, as an ISO instant. Null when there is none. */
export function wallToIso(wall: string | null): string | null {
  if (!wall) return null;
  const t = new Date(wall);
  return Number.isFinite(t.getTime()) ? t.toISOString() : null;
}

/** Reads a picked photo: its bytes' capture time, and the picture itself drawn upright. Browser only. */
export async function readPhoto(file: Blob): Promise<{ bitmap: ImageBitmap; takenAt: string | null }> {
  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const takenAt = wallToIso(exifTakenAt(head));
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  return { bitmap, takenAt };
}

/** Draws the crop at most 1600 px on its long side and encodes it as a JPEG under 400 KB where it can. Browser only. */
export async function encodePhoto(bitmap: ImageBitmap, crop: Crop): Promise<Blob> {
  const size = fitSize(crop.w, crop.h);
  const canvas = document.createElement("canvas");
  canvas.width = size.w; canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This phone can't prepare the photo.");
  ctx.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, size.w, size.h);
  let last: Blob | null = null;
  for (const q of QUALITIES) {
    last = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", q));
    if (last && last.size <= TARGET_BYTES) return last;
  }
  if (!last) throw new Error("This phone can't prepare the photo.");
  return last;
}

/** Sends one prepared photo to its signed address. */
export async function uploadPhoto(url: string, blob: Blob): Promise<void> {
  const res = await fetch(url, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg", "x-upsert": "false" } });
  if (!res.ok) throw new Error("The photo didn't upload. Check your signal and try again.");
}
