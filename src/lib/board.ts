/**
 * The port board's rules (docs/PORT-BOARD.md, the owner's add-on spec of 18 Dec 2026): which fish can go on a board,
 * the weight limits, the catch-date window, the photo-time check and board names. Pure, shared by the phone and the
 * server; the server applies them again and is the one that decides.
 */

export const BOARD_SPECIES = ["chinook", "coho", "lake_trout", "steelhead", "brown_trout"] as const;
export type BoardSpecies = (typeof BOARD_SPECIES)[number];
export const isBoardSpecies = (s: string | null | undefined): s is BoardSpecies => !!s && (BOARD_SPECIES as readonly string[]).includes(s);
export const SPECIES_NAME: Record<BoardSpecies, string> = { chinook: "Chinook", coho: "Coho", lake_trout: "Lake trout", steelhead: "Steelhead", brown_trout: "Brown trout" };

export interface BoardLimits {
  /** Michigan state records, lb: above this an entry is not taken. */
  record: Record<BoardSpecies, number>;
  /** At or above this an entry is flagged for a closer look; it can still be approved. */
  closer: Record<BoardSpecies, number>;
  min_lb: number;
  max_age_days: number;
  photo_hours: number;
}
/**
 * The spec's values, read from the DNR's state record list on Dec 18, 2026. The server reads the live values from the
 * thresholds table (board_record_lb_*, board_closer_lb_*, board_min_lb, board_max_age_days, board_photo_hours), so
 * the owner can change them without a deploy; these are only the fallback.
 */
export const BOARD_DEFAULTS: BoardLimits = {
  record: { chinook: 47.86, coho: 30.56, lake_trout: 61.5, steelhead: 26.5, brown_trout: 41.45 },
  closer: { chinook: 35, coho: 22, lake_trout: 35, steelhead: 20, brown_trout: 30 },
  min_lb: 1.0, max_age_days: 30, photo_hours: 24,
};

export const RECORD_MESSAGE = "That would beat the Michigan state record. Contact a DNR fisheries biologist to have it certified, then send us the result.";
export type WeightCheck = { ok: true; flags: ("heavy")[] } | { ok: false; error: string };
export function checkWeight(species: BoardSpecies, lb: number, limits: BoardLimits): WeightCheck {
  if (!Number.isFinite(lb)) return { ok: false, error: "Enter the weight in pounds." };
  if (Math.abs(lb * 10 - Math.round(lb * 10)) > 1e-6) return { ok: false, error: "Give the weight to one decimal, like 12.3." };
  if (lb < limits.min_lb) return { ok: false, error: `A fish has to weigh at least ${limits.min_lb.toFixed(1)} lb to go on the board.` };
  if (lb > limits.record[species]) return { ok: false, error: RECORD_MESSAGE };
  return { ok: true, flags: lb >= limits.closer[species] ? ["heavy"] : [] };
}

/** The calendar day it is now in a time zone, as YYYY-MM-DD. */
export function dayIn(now: Date, timeZone: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const dayNumber = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86_400_000;
export const seasonOf = (caughtOn: string) => Number(caughtOn.slice(0, 4));

/** Why a catch date can't go on this season's board, or null. Days are counted in the port's time zone. */
export function dateProblem(caughtOn: string, now: Date, timeZone: string, maxAgeDays = BOARD_DEFAULTS.max_age_days): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(caughtOn)) return "That catch date can't be read.";
  const today = dayIn(now, timeZone);
  if (caughtOn > today) return "That catch date is in the future.";
  if (seasonOf(caughtOn) < seasonOf(today)) return "That fish was caught last season. Boards start again each January.";
  if (dayNumber(today) - dayNumber(caughtOn) > maxAgeDays) return `Fish go on the board within ${maxAgeDays} days of the catch.`;
  return null;
}

/** A photo taken more than `hours` from the logged catch time is flagged for the reviewer. No capture time is no flag. */
export function captureFlag(takenAt: string | null, caughtAt: string, hours: number): boolean {
  if (!takenAt) return false;
  const a = Date.parse(takenAt), b = Date.parse(caughtAt);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) > hours * 3_600_000;
}

/** Why a board name won't do, or null. 2 to 24 characters, no links. Not unique: the reviewer sees every name. */
export function boardNameProblem(raw: string): string | null {
  const name = raw.trim();
  if (name.length < 2 || name.length > 24) return "Use 2 to 24 characters.";
  if (/(https?:|www\.|\.(com|net|org|co|io|us|ca|app|biz|info|me|fish)\b)/i.test(name)) return "Leave out links and web addresses.";
  if (!/^[\p{L}\p{N} .,'’&()\-_!?]+$/u.test(name)) return "Use letters, numbers, spaces and simple punctuation.";
  return null;
}

/**
 * The time a photo was taken, from its Exif DateTimeOriginal (or DateTime), as local wall time "YYYY-MM-DDTHH:MM:SS"
 * with no zone. Read on the phone before the photo is re-drawn, because re-drawing drops every tag, location included.
 * Null when the file has none or is not a JPEG. Reads tags only: nothing in a photo is ever acted on.
 */
export function exifTakenAt(bytes: Uint8Array): string | null {
  try {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let i = 2;
    while (i + 4 <= bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1]!, len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
      if (marker === 0xd9 || marker === 0xda) return null;
      if (marker === 0xe1 && String.fromCharCode(...bytes.slice(i + 4, i + 8)) === "Exif") return fromTiff(bytes.subarray(i + 10, i + 2 + len));
      i += 2 + len;
    }
    return null;
  } catch { return null; }
}
function fromTiff(t: Uint8Array): string | null {
  if (t.length < 8) return null;
  const le = t[0] === 0x49;
  const u16 = (o: number) => { if (o + 2 > t.length) throw new Error("short"); return le ? t[o]! | (t[o + 1]! << 8) : (t[o]! << 8) | t[o + 1]!; };
  const u32 = (o: number) => { if (o + 4 > t.length) throw new Error("short"); return le ? (t[o]! | (t[o + 1]! << 8) | (t[o + 2]! << 16) | (t[o + 3]! << 24)) >>> 0 : ((t[o]! << 24) | (t[o + 1]! << 16) | (t[o + 2]! << 8) | t[o + 3]!) >>> 0; };
  const tag = (ifd: number, want: number): number | null => {
    const n = u16(ifd);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12;
      if (u16(e) === want) return e;
    }
    return null;
  };
  const text = (entry: number) => {
    const count = u32(entry + 4), off = count <= 4 ? entry + 8 : u32(entry + 8);
    if (off + count > t.length) throw new Error("short");
    return String.fromCharCode(...t.slice(off, off + count)).replace(/\0.*$/, "");
  };
  const ifd0 = u32(4);
  const exifPtr = tag(ifd0, 0x8769);
  const original = exifPtr !== null ? tag(u32(exifPtr + 8), 0x9003) : null;
  const plain = tag(ifd0, 0x0132);
  const raw = original !== null ? text(original) : plain !== null ? text(plain) : null;
  const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m || m[1] === "0000" || m[2] === "00") return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

export const ENTRY_STATUS = ["pending", "approved", "rejected", "removed"] as const;
export type EntryStatus = (typeof ENTRY_STATUS)[number];
export const REJECT_REASONS = [
  { key: "photo_unclear", label: "Photo unclear" },
  { key: "not_fish_photo", label: "Not a fish photo" },
  { key: "wrong_species", label: "Wrong species" },
  { key: "weight", label: "Weight not believable" },
  { key: "board_name", label: "Board name" },
  { key: "people", label: "People in photo" },
  { key: "other", label: "Other" },
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number]["key"];
/** What each flag means, in plain words, for the review queue. */
export const FLAG_WORDS: Record<string, string> = {
  heavy: "At or above the closer-look weight for this fish.",
  date_mismatch: "The photo was taken more than a day from the logged catch time.",
};
