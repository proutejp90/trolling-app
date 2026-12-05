/**
 * The Weather screen's data (docs/WEATHER-RADAR.md, 2): today's conditions for one port, read from the cache with no
 * answers. Weather doesn't depend on clarity or lure depth, so nothing is asked and no setup is built.
 */
import { buildConditions, loadConditions, type Conditions, type TimeOfDay } from "./conditions";
import type { Queryable } from "./db";
import { localDate } from "./forecast-panel";
import { portSlug } from "@/lib/lake-map";
import { bundledRuleset, loadRuleset } from "./ruleset";
import { clockReading } from "./clock";
import { sunTimes } from "./sun";
import { latestProbe, type ProbeStatus } from "./log/probe";

export class UnknownWeatherPortError extends Error {}

export interface Weather { conditions: Conditions; probe: ProbeStatus | null }

/** `port` is a port's name or its slug ("Muskegon" or "muskegon"). */
export async function weather(port: string, deps: { db: Queryable | null; now: Date; user?: { id: string } | null }): Promise<Weather> {
  const ruleset = deps.db ? await loadRuleset(deps.db) : bundledRuleset();
  const want = port.trim().toLowerCase();
  const row = ruleset.ports.find((p) => p.name.toLowerCase() === want || portSlug(p.name) === want);
  if (!row) throw new UnknownWeatherPortError(`Unknown port: ${port}`);
  const date = localDate(deps.now, row.time_zone ?? "America/Detroit");
  // The same window Home uses for today, read from the clock, so the forecast covers the same hours as Home's.
  const limit = (name: string, fallback: number) => { const v = Number(ruleset.thresholds.find((t) => t.name === name)?.value); return Number.isFinite(v) ? v : fallback; };
  const window: TimeOfDay = clockReading(sunTimes(date, row.lat, row.lon), deps.now, null, {
    lowLightMinutes: limit("low_light_minutes", 45), firstLightEndH: limit("first_light_end_h", 1.5), middayStartH: limit("midday_start_h", 4),
    eveningStartH: limit("evening_start_h", 2.5), maxSkewMinutes: limit("clock_max_skew_minutes", 10),
  })?.use ?? "now";
  const conditions = deps.db && row.id
    ? await loadConditions(deps.db, row, date, window, deps.now, ruleset.thresholds)
    : buildConditions({ port: row, date, timeOfDay: window, now: deps.now, observations: [], forecasts: [], thresholds: ruleset.thresholds, connected: false });
  // A signed-in angler's own probe reading, charted under Temperature at depth as on Conditions. Read for them alone.
  const probe = deps.db && deps.user
    ? await latestProbe(deps.db, deps.user.id, deps.now, { maxAgeHours: limit("probe_max_age_h", 3), maxMiles: limit("probe_max_miles", 5) }, null)
    : null;
  return { conditions, probe };
}
