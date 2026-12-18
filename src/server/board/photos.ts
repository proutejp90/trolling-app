/**
 * A board photo as it is kept (docs/PORT-BOARD.md, 3). The phone already shrank it and re-drew it, which drops every
 * embedded tag; the server does not trust that. It re-encodes whatever arrived: JPEG at most 1600 px on the long
 * side, turned upright, with no metadata of any kind, so no location can ride along. Anything that is not a JPEG or
 * WebP picture, or is over 2 MB, is refused. Text inside a picture is never read.
 */
import sharp from "sharp";
import { MAX_UPLOAD_BYTES } from "./store";

export class PhotoRefused extends Error {}

export async function cleanPhoto(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new PhotoRefused("That photo is over 2 MB. Try again; the app shrinks it before sending.");
  let format: string | undefined;
  try { format = (await sharp(bytes).metadata()).format; } catch { throw new PhotoRefused("That file isn't a photo the board can take."); }
  if (format !== "jpeg" && format !== "webp") throw new PhotoRefused("Send a JPEG or WebP photo.");
  // sharp writes no metadata unless asked to: no Exif, no GPS, no XMP, no ICC profile.
  const out = await sharp(bytes).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  const check = await sharp(out).metadata();
  if (check.exif || check.xmp || check.iptc) throw new Error("A cleaned photo still carried metadata.");
  return new Uint8Array(out);
}

/** Whether a stored photo carries any embedded metadata a location could hide in. For tests and the server's own check. */
export async function carriesMetadata(bytes: Uint8Array): Promise<boolean> {
  const m = await sharp(bytes).metadata();
  return Boolean(m.exif || m.xmp || m.iptc);
}
