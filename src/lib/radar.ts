/**
 * The radar card's words (docs/WEATHER-RADAR.md, 3 and 4). The conditions job stores the facts; this writes the
 * line and its source in the port's time. Any time named is "likely" or "possible", never bare.
 */
export type RadarKind = "dry" | "rain" | "snow" | "storms" | "storms_near";
export interface RadarFacts {
  kind: RadarKind;
  /** "model" for the HRRR forecast, "live" for the radar mosaic. */
  source: "model" | "live";
  /** The first frame the line names. */
  at: string | null;
  /** How many hours stay dry. */
  hours: number | null;
  run_at: string | null;
  /** The newest live frame the job sampled. */
  live_at: string | null;
  storm_miles: number | null;
  storm_bearing: string | null;
  /** The distance around the port the line samples (the radar_near_miles threshold), ringed on the Radar side. */
  near_miles?: number | null;
  /** The radar_light_dbz and radar_heavy_dbz thresholds: the phone drops returns below light and draws its ramp from
   *  light to heavy (docs/WEATHER-RADAR.md, Drawing the radar, 6). */
  light_dbz?: number | null;
  heavy_dbz?: number | null;
}
export type RadarIcon = "sun" | "rain" | "storm" | "snow";

/** "2 PM", or "2:30 PM" off the hour. */
export function shortClock(iso: string, timeZone: string): string {
  const t = new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  return t.replace(":00 ", " ");
}

export function radarLine(f: RadarFacts, timeZone: string): { kind: RadarKind; icon: RadarIcon; line: string; source: string } {
  const at = f.at ? shortClock(f.at, timeZone) : "";
  const source = f.source === "live"
    ? `Live radar, heavy returns ${f.storm_miles} mi ${f.storm_bearing}`
    : `Model forecast, ${f.run_at ? shortClock(f.run_at, timeZone) : "latest"} run`;
  switch (f.kind) {
    case "storms_near": return { kind: f.kind, icon: "storm", line: "Storms near now", source };
    case "storms": return { kind: f.kind, icon: "storm", line: `Storms possible around ${at}`, source };
    case "rain": return { kind: f.kind, icon: "rain", line: `Rain likely around ${at}`, source };
    case "snow": return { kind: f.kind, icon: "snow", line: `Snow likely around ${at}`, source };
    default: return { kind: "dry", icon: "sun", line: f.hours === 1 ? "Dry for the next hour" : `Dry for the next ${f.hours} hours`, source };
  }
}
