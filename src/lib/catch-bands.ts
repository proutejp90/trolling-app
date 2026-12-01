/**
 * How a logged fish is coarsened before it is shared (docs/BUILD-SPEC.md, "Shared catch reports"): depth in 20 ft
 * bands, speed in 0.2 mph bands, the zone from the water's depth, and a time window instead of the time.
 */
export type Zone = "near" | "mid" | "offshore";
export type TimeWindow = "early" | "morning" | "midday" | "afternoon" | "evening";

/** Water this deep or less is near shore; to MID_MAX_FT is mid; deeper is offshore. */
export const NEAR_MAX_FT = 60;
export const MID_MAX_FT = 150;

export const depthBand = (ft: number | null): number | null => (ft === null ? null : Math.floor(ft / 20) * 20);
export const speedBand = (mph: number | null): number | null => (mph === null ? null : Math.floor(mph * 5 + 1e-9) / 5);
export const zoneFor = (waterFt: number | null): Zone | null => (waterFt === null ? null : waterFt <= NEAR_MAX_FT ? "near" : waterFt <= MID_MAX_FT ? "mid" : "offshore");

/** Before 8 AM, 8 to 11, 11 to 3, 3 to 7, and after 7 PM, at the port's clock. */
export function timeWindow(at: Date, timeZone: string): TimeWindow {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(at));
  return hour < 8 ? "early" : hour < 11 ? "morning" : hour < 15 ? "midday" : hour < 19 ? "afternoon" : "evening";
}

export const WINDOW_LABEL: Record<TimeWindow, string> = { early: "Before 8 AM", morning: "8 to 11 AM", midday: "11 AM to 3 PM", afternoon: "3 to 7 PM", evening: "After 7 PM" };
