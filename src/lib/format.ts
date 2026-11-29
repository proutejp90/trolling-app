/** Small formatters shared by the screens. No React, so they can be tested alone. */

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** How long ago a reading was taken. Hours up to `daysFromHours`, days after. */
export function ago(minutes: number, daysFromHours = 36): string {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${count(minutes, "minute")} ago`;
  if (minutes < daysFromHours * 60) return `${count(Math.round(minutes / 60), "hour")} ago`;
  return `${count(Math.round(minutes / 1440), "day")} ago`;
}

export interface Wind48h { station: string | null; hours: number; north_east_hours: number | null; enough: boolean; used: boolean }

/** The line under "Wind, last 48 hours". */
export function windHistoryLine(w: Wind48h, daysToTrip: number): string {
  if (!w.enough) return `Wind history needs a day of readings. ${w.hours ? `${count(w.hours, "hour")} so far` : "None so far"}.`;
  const line = `${w.station}: ${w.north_east_hours} of ${w.hours} hours from the north or east.`;
  if (w.used) return line;
  return daysToTrip < 0 ? `${line} Not used: this date has passed.` : `${line} Not used for this trip: it is ${count(daysToTrip, "day")} away.`;
}

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
export const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8]!;
const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** One of sixteen compass points for a bearing. */
export const compassPoint = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16]!;
/** "SW (222°)": the direction wind blows from, as a compass point and degrees. */
export const windFrom = (deg: number) => `${compassPoint(deg)} (${Math.round(((deg % 360) + 360) % 360) % 360}°)`;
/** "July 15" from an ISO date. */
export const monthName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" });

interface MeasuredInput {
  surface_source: "Measured" | "Modeled" | null; water_temp_surface_f: number | null; surface_station: { name: string; age_minutes: number } | null;
  readings: { station: string; in_range: boolean; age_minutes: number; wind_speed_mph: number | null; wind_dir_deg: number | null; used_for: string[] }[];
  forecast_panel: { observed_waves: { station: string; height_ft: number; age_minutes: number } | null };
}

/**
 * What stations within range are measuring right now, one line each, every value with its
 * station and age. Only measurements: a modeled temperature is not listed here.
 */
export function measuredNow(c: MeasuredInput): string[] {
  const lines: string[] = [];
  if (c.surface_source === "Measured" && c.water_temp_surface_f !== null && c.surface_station) lines.push(`Water ${c.water_temp_surface_f} °F at the surface. ${c.surface_station.name}, ${ago(c.surface_station.age_minutes)}.`);
  const near = c.readings.filter((r) => r.in_range && r.wind_speed_mph !== null);
  const wind = near.find((r) => r.used_for.includes("wind")) ?? near[0];
  if (wind) lines.push(`Wind ${Math.round(wind.wind_speed_mph!)} mph${wind.wind_dir_deg !== null ? ` from ${windFrom(wind.wind_dir_deg)}` : ""}. ${wind.station}, ${ago(wind.age_minutes)}.`);
  const waves = c.forecast_panel.observed_waves;
  if (waves) lines.push(`Waves ${waves.height_ft} ft. ${waves.station}, ${ago(waves.age_minutes)}.`);
  return lines;
}
