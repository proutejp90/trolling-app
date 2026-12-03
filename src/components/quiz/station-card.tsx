"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useRef } from "react";
import type { StationReading, TrendHour } from "@/server/conditions";
import { ChartFrame } from "@/components/charts/frame";
import { Line } from "@/components/charts/line";
import { Chip, ChipRow } from "@/components/ui/chip";
import { MutedPanel, Panel, PanelBody } from "@/components/ui/panel";
import { ago, windFrom } from "@/lib/format";

const hourOf = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone });
const TICKS = [48, 36, 24, 12, 1];

/** One reading over 48 hours: its own chart, its own axis, its own table. Never two readings on one axis. */
function Trend({ title, unit, trend, value, extra, source, timeZone, digits = 1 }: {
  title: string; unit: string; trend: TrendHour[]; value: (t: TrendHour) => number | null; extra?: (t: TrendHour) => string; source: string; timeZone: string; digits?: number;
}) {
  const rows = trend.filter((t) => value(t) !== null);
  if (rows.length < 2) return null;
  return (
    <Panel>
      <PanelBody>
        <ChartFrame
          title={`${title}, last 48 hours`} hint="Tap to read" source={source}
          table={{ caption: `${title} by hour`, head: ["Hour", unit], rows: [...rows].reverse().map((t) => [hourOf(t.at, timeZone), `${value(t)!.toFixed(digits)}${extra ? ` ${extra(t)}` : ""}`]) }}
        >
          <Line
            label={`${title} over the last 48 hours, latest ${value(rows.at(-1)!)!.toFixed(digits)} ${unit}`} maxGap={1.5} format={(v) => `${Number(v.toFixed(digits))}`} unit={unit}
            points={trend.map((t) => ({ x: -t.hours_ago, y: value(t), tap: value(t) === null ? "" : `${value(t)!.toFixed(digits)} ${unit}${extra ? ` ${extra(t)}` : ""}, ${hourOf(t.at, timeZone)}` }))}
            xTicks={TICKS.map((h) => ({ x: -h, label: h === 1 ? "Now" : `${h} h ago` }))}
          />
        </ChartFrame>
      </PanelBody>
    </Panel>
  );
}

/** A station's card: what it has measured over the last 48 hours, drawn. It gives no rating of any of it. */
export function StationCard({ r, timeZone, onBack, backLabel = "All conditions" }: { r: StationReading; timeZone: string; onBack: () => void; backLabel?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  const source = `${r.station}, ${r.sources.join(" and ")} · measured · reading from ${ago(r.age_minutes)}`;
  const any = r.trend.some((t) => t.water_temp_f !== null || t.wind_speed_mph !== null || t.wave_height_ft !== null);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <button type="button" onClick={onBack} className="-ml-2 inline-flex h-touch items-center gap-2 self-start rounded-md px-2 text-ink-2 hover:bg-surface-3 hover:text-ink">
        <ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" /> {backLabel}
      </button>
      <div>
        <h1 ref={heading} className="text-title-2" tabIndex={-1}>{r.station}</h1>
        <p className="text-small text-ink-2">{r.distance_mi} mi away · reading from {ago(r.age_minutes)}</p>
        <ChipRow className="mt-2">{r.sources.map((s) => <Chip key={s} kind="source">{s}</Chip>)}{r.used_for.map((u) => <Chip key={u} tone="lume">Used for {u}</Chip>)}</ChipRow>
      </div>
      <Trend title="Wind speed" unit="mph" trend={r.trend} value={(t) => t.wind_speed_mph} extra={(t) => (t.wind_dir_deg === null ? "" : `from ${windFrom(t.wind_dir_deg)}`)} source={source} timeZone={timeZone} />
      <Trend title="Wave height" unit="ft" trend={r.trend} value={(t) => t.wave_height_ft} source={source} timeZone={timeZone} />
      <Trend title="Water temperature" unit="°F" trend={r.trend} value={(t) => t.water_temp_f} source={source} timeZone={timeZone} />
      {!any ? <MutedPanel><p className="text-ink-2">This station has reported nothing the app charts in the last 48 hours.</p></MutedPanel> : null}
    </div>
  );
}
