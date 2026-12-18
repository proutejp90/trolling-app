import { describe, expect, it } from "vitest";
import { BOARD_DEFAULTS, boardNameProblem, captureFlag, checkWeight, dateProblem, exifTakenAt, isBoardSpecies, seasonOf, type BoardLimits } from "@/lib/board";

const L: BoardLimits = BOARD_DEFAULTS;

describe("checkWeight", () => {
  it("refuses anything under 1.0 lb", () => {
    expect(checkWeight("chinook", 0.9, L)).toEqual({ ok: false, error: "A fish has to weigh at least 1.0 lb to go on the board." });
  });
  it("refuses a weight above the Michigan state record, with the DNR message", () => {
    expect(checkWeight("chinook", 47.9, L)).toEqual({ ok: false, error: "That would beat the Michigan state record. Contact a DNR fisheries biologist to have it certified, then send us the result." });
    expect(checkWeight("coho", 30.6, L).ok).toBe(false);
  });
  it("takes the state record itself, flagged for a closer look", () => {
    expect(checkWeight("lake_trout", 61.5, L)).toEqual({ ok: true, flags: ["heavy"] });
  });
  it("flags at or above the closer look weight, and not below it", () => {
    expect(checkWeight("chinook", 35.0, L)).toEqual({ ok: true, flags: ["heavy"] });
    expect(checkWeight("chinook", 34.9, L)).toEqual({ ok: true, flags: [] });
    expect(checkWeight("steelhead", 20, L).ok && checkWeight("steelhead", 20, L)).toEqual({ ok: true, flags: ["heavy"] });
    expect(checkWeight("brown_trout", 29.9, L)).toEqual({ ok: true, flags: [] });
  });
  it("wants one decimal at most", () => {
    expect(checkWeight("coho", 12.34, L)).toEqual({ ok: false, error: "Give the weight to one decimal, like 12.3." });
  });
  it("uses the limits it is given, so the owner can change them", () => {
    expect(checkWeight("chinook", 40, { ...L, record: { ...L.record, chinook: 39 } }).ok).toBe(false);
  });
});

describe("dateProblem", () => {
  const now = new Date("2026-08-30T15:00:00Z");
  it("takes a catch from today or up to 30 days back, in the same calendar year", () => {
    expect(dateProblem("2026-08-28", now, "America/Detroit")).toBeNull();
    expect(dateProblem("2026-07-31", now, "America/Detroit")).toBeNull();
  });
  it("refuses a catch in the future, older than 30 days, or from last season", () => {
    expect(dateProblem("2026-08-31", now, "America/Detroit")).toBe("That catch date is in the future.");
    expect(dateProblem("2026-07-30", now, "America/Detroit")).toBe("Fish go on the board within 30 days of the catch.");
    expect(dateProblem("2025-12-31", new Date("2026-01-05T15:00:00Z"), "America/Detroit")).toBe("That fish was caught last season. Boards start again each January.");
  });
  it("counts days in the port's time zone", () => {
    // 1 AM UTC on Aug 31 is still Aug 30 in Michigan.
    expect(dateProblem("2026-08-30", new Date("2026-08-31T01:00:00Z"), "America/Detroit")).toBeNull();
  });
});

describe("seasonOf", () => {
  it("is the calendar year of the catch", () => expect(seasonOf("2026-08-28")).toBe(2026));
});

describe("captureFlag", () => {
  const caught = "2026-08-28T10:42:00Z";
  it("flags a photo taken more than 24 hours from the catch, either way", () => {
    expect(captureFlag("2026-08-29T10:43:00Z", caught, 24)).toBe(true);
    expect(captureFlag("2026-08-27T10:41:00Z", caught, 24)).toBe(true);
  });
  it("does not flag within 24 hours, or with no capture time", () => {
    expect(captureFlag("2026-08-29T10:41:00Z", caught, 24)).toBe(false);
    expect(captureFlag(null, caught, 24)).toBe(false);
  });
});

describe("boardNameProblem", () => {
  it("wants 2 to 24 characters after trimming", () => {
    expect(boardNameProblem(" Mike R. ")).toBeNull();
    expect(boardNameProblem("M")).toBe("Use 2 to 24 characters.");
    expect(boardNameProblem("x".repeat(25))).toBe("Use 2 to 24 characters.");
    expect(boardNameProblem("   ")).toBe("Use 2 to 24 characters.");
  });
  it("keeps out links and anything that is not a name", () => {
    expect(boardNameProblem("www.mycharter.com")).toBe("Leave out links and web addresses.");
    expect(boardNameProblem("https://x.co")).toBe("Leave out links and web addresses.");
    expect(boardNameProblem("Bob\u0000")).toBe("Use letters, numbers, spaces and simple punctuation.");
  });
});

describe("isBoardSpecies", () => {
  it("takes the five board fish only", () => {
    for (const s of ["chinook", "coho", "lake_trout", "steelhead", "brown_trout"]) expect(isBoardSpecies(s)).toBe(true);
    for (const s of ["walleye", "other", null, ""]) expect(isBoardSpecies(s)).toBe(false);
  });
});

/** A minimal JPEG: SOI, an APP1 Exif segment with DateTimeOriginal in the Exif IFD, then EOI. */
function jpegWithDate(date: string, littleEndian = true): Uint8Array {
  const le = littleEndian;
  const u16 = (n: number) => (le ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (le ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  const ascii = [...date].map((c) => c.charCodeAt(0)).concat(0); // 20 bytes
  // TIFF header (8) + IFD0 with one entry (2 + 12 + 4) = 26, Exif IFD at 26 with one entry (2 + 12 + 4) = 44, the string at 44.
  const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8),
    ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0),
    ...u16(1), ...u16(0x9003), ...u16(2), ...u32(ascii.length), ...u32(44), ...u32(0),
    ...ascii];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body, 0xff, 0xd9]);
}

describe("exifTakenAt", () => {
  it("reads DateTimeOriginal as local wall time, both byte orders", () => {
    expect(exifTakenAt(jpegWithDate("2026:08:28 06:42:10"))).toBe("2026-08-28T06:42:10");
    expect(exifTakenAt(jpegWithDate("2026:08:28 06:42:10", false))).toBe("2026-08-28T06:42:10");
  });
  it("gives null for a photo with no date, a broken file, or not a JPEG", () => {
    expect(exifTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(exifTakenAt(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(exifTakenAt(jpegWithDate("0000:00:00 00:00:00"))).toBeNull();
    const cut = jpegWithDate("2026:08:28 06:42:10").slice(0, 30);
    expect(exifTakenAt(cut)).toBeNull();
  });
});
