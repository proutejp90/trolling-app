"use client";

import { useRef, useState, type ReactNode } from "react";
import type { ModelView } from "@/server/model";
import { Chip } from "@/components/ui/chip";
import { steepest } from "@/lib/water-column";
import { DataField } from "@/components/ui/data-field";
import { Panel, PanelHeader } from "@/components/ui/panel";

/** A profile's frame: its own panel, or, inside a section that is already a panel, just a headed block. */
function Shell({ bare, title, chip, children }: { bare?: boolean; title: string; chip: ReactNode; children: ReactNode }) {
  if (!bare) return <Panel><PanelHeader title={title} right={chip} />{children}</Panel>;
  return (
    <div className="border-b border-border last:border-b-0">
      <div className="flex items-center justify-between gap-2 px-4 pt-3"><h3 className="wl-label">{title}</h3>{chip}</div>
      {children}
    </div>
  );
}

const POINT_NAME = { near: "Near shore", mid: "Mid", off: "Offshore" } as const;
type Point = ModelView["points"][number];

/**
 * Temperature against depth for one sample point: one line, depth running down the page.
 * The break is a shaded band with its range written beside it, so it never depends on color.
 */
function DepthChart({ point, label }: { point: Pick<Point, "profile" | "water_depth_ft" | "break_ft">; label: string }) {
  const W = 320, H = 240, left = 44, right = 12, top = 24, bottom = 12;
  const temps = point.profile.map((p) => p.temp_f);
  const lo = Math.floor(Math.min(...temps)) - 1, hi = Math.ceil(Math.max(...temps)) + 1;
  const x = (t: number) => left + ((t - lo) / (hi - lo)) * (W - left - right);
  const y = (d: number) => top + (d / point.water_depth_ft) * (H - top - bottom);
  const line = point.profile.map((p, i) => `${i ? "L" : "M"}${x(p.temp_f).toFixed(1)},${y(p.depth_ft).toFixed(1)}`).join(" ");
  const depthTicks = [0, Math.round(point.water_depth_ft / 2), point.water_depth_ft];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full">
      {point.break_ft ? (
        <>
          <rect x={left} y={y(point.break_ft.min)} width={W - left - right} height={Math.max(2, y(point.break_ft.max) - y(point.break_ft.min))} fill="var(--surface-3)" />
          {/* Above the break the water is warm, so the line is on the right and the label sits clear of it on the left. */}
          <text x={left + 6} y={y(point.break_ft.min) - 4} fontSize="11" fill="var(--ink-2)">{point.break_ft.min === point.break_ft.max ? `Break ${point.break_ft.min} ft` : `Break ${point.break_ft.min} to ${point.break_ft.max} ft`}</text>
        </>
      ) : null}
      {/* Recessive frame: the surface line, depth ticks and the temperature range. */}
      <line x1={left} y1={top} x2={W - right} y2={top} stroke="var(--glass-hair)" />
      <line x1={left} y1={top} x2={left} y2={H - bottom} stroke="var(--glass-hair)" />
      {depthTicks.map((d) => <text key={d} x={left - 6} y={y(d) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">{d} ft</text>)}
      <text x={left} y={top - 8} fontSize="11" fill="var(--ink-3)">{lo} °F</text>
      <text x={W - right} y={top - 8} textAnchor="end" fontSize="11" fill="var(--ink-3)">{hi} °F</text>
      <path d={line} fill="none" stroke="var(--lume)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {point.profile.map((p) => (
        <g key={p.depth_ft}>
          <circle cx={x(p.temp_f)} cy={y(p.depth_ft)} r="3" fill="var(--lume)" stroke="var(--surface-2)" strokeWidth="1.5" />
          {/* A larger target than the mark, so a finger or pointer finds it. */}
          <circle cx={x(p.temp_f)} cy={y(p.depth_ft)} r="10" fill="transparent"><title>{p.depth_ft} ft down: {p.temp_f} °F</title></circle>
        </g>
      ))}
    </svg>
  );
}

/** NOAA's lake model at the three sample points. Everything here is modeled, and says so. */
export function ModelProfile({ model, now, timeZone, bare }: { model: ModelView; now: string; timeZone: string; bare?: boolean }) {
  const [label, setLabel] = useState(model.point);
  // Which way the selection moved, so the content slides from that side (Tabs and segmented control).
  const order = model.points.map((p) => p.label);
  const prevAt = useRef(0);
  const point = model.points.find((p) => p.label === label) ?? model.points[0]!;
  const when = new Date(point.valid_at).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone });
  const age = Math.round((new Date(now).getTime() - new Date(model.run_at).getTime()) / 3_600_000);
  return (
    <Shell bare={bare} title={bare ? "NOAA lake model" : "Temperature at depth"} chip={<Chip kind="source" tone="lume">{model.is_forecast ? "Modeled forecast" : "Modeled"}</Chip>}>
      <div className="flex flex-col gap-2 border-b border-border p-4">
        <p className="text-small text-ink-3">
          NOAA lake model{model.is_forecast ? `, forecast for ${when}` : ""}, run {age <= 0 ? "under an hour" : `${age} ${age === 1 ? "hour" : "hours"}`} ago. Modeled, not measured, and it can be wrong near shore.
        </p>
        <div className="flex gap-2" role="group" aria-label="Sample point">
          {model.points.map((p) => (
            <button
              key={p.label} type="button" aria-pressed={p.label === point.label} onClick={() => { prevAt.current = order.indexOf(point.label); setLabel(p.label); }}
              className={`m-select inline-flex min-h-touch flex-1 flex-col items-center justify-center rounded-md border px-2 text-small ${p.label === point.label ? "border-border-strong bg-lume-soft font-medium text-ink" : "border-border-strong bg-surface-2 text-ink-2 hover:border-border-strong"}`}
            >
              <span>{POINT_NAME[p.label]}</span>
              <span className="tabular-nums text-ink-3">{p.water_depth_ft} ft<span className="sr-only"> of water</span></span>
            </button>
          ))}
        </div>
      </div>
      {/* Keyed by the sample point: the content crossfades with a small move when the segment changes. */}
      <div key={point.label} className="m-tab-content p-4" data-dir={order.indexOf(point.label) < prevAt.current ? "back" : undefined}>
        <p className="text-ink-2 tabular-nums">
          {point.break_ft ? `Break ${point.break_ft.min} to ${point.break_ft.max} ft down.` : point.mixed ? `No break: the water is mixed, ${point.mixed.min_f} to ${point.mixed.max_f} °F from top to bottom.` : "No break: the water does not cool with depth here."}
          {point.surface_temp_f !== null ? ` Surface ${point.surface_temp_f} °F.` : ""}
          {model.is_forecast && label === model.point && model.break_today_ft ? ` Today's break: ${model.break_today_ft.min} to ${model.break_today_ft.max} ft.` : ""}
        </p>
        <p className="text-small text-ink-3">The model resolves about {point.layer_ft} ft here, so the break is a range.</p>
        <div className="mt-2"><DepthChart point={point} label={`Modeled water temperature by depth, ${POINT_NAME[point.label].toLowerCase()} point, over ${point.water_depth_ft} feet of water`} /></div>
        <details className="mt-2">
          <summary className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center text-ink-2">Show as a table</summary>
          <table className="w-full text-small tabular-nums text-ink-2">
            <caption className="sr-only">Modeled temperature by depth</caption>
            <tbody>
              {point.profile.map((p) => (
                <tr key={p.depth_ft} className="border-t border-border">
                  <th scope="row" className="py-1 text-left font-normal">{p.depth_ft} ft</th>
                  <td className="py-1 text-right">{p.temp_f} °F</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </Shell>
  );
}

const minutes = (m: number) => (m < 60 ? `${m} ${m === 1 ? "minute" : "minutes"} ago` : `${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? "hour" : "hours"} ago`);

/**
 * Temperature at depth as someone measured it: the angler's own probe, or a buoy's thermistor
 * string. The source is named and its age said. With only a break depth there is no line to
 * draw, so the break is stated in words.
 */
export function MeasuredProfile({ source, who, minutesAgo, profile, breakFt, note, bare }: {
  source: "Your probe" | "Measured"; who: string; minutesAgo: number | null; profile: { depth_ft: number; temp_f: number }[] | null; breakFt: number | null; note?: string | null; bare?: boolean;
}) {
  const points = [...(profile ?? [])].sort((a, b) => a.depth_ft - b.depth_ft);
  const at = breakFt ?? (points.length >= 2 ? steepest(points) : null);
  const deepest = Math.max(at ?? 0, ...points.map((p) => p.depth_ft));
  return (
    <Shell bare={bare} title={bare ? who : "Temperature at depth"} chip={<Chip kind="source" tone="sonar">{source}</Chip>}>
      <div className="border-b border-border">
        <DataField label="Break" value={at} unit="ft down" sub={at === null ? "No break in this reading" : undefined} />
      </div>
      <div className="p-4">
        <p className="text-small text-ink-3">{who}{minutesAgo !== null ? `, ${minutes(minutesAgo)}` : ""}.{note ? ` ${note}` : ""}</p>
        {points.length >= 2 ? (
          <>
            <div className="mt-2"><DepthChart point={{ profile: points, water_depth_ft: Math.ceil((deepest + 10) / 10) * 10, break_ft: at !== null ? { min: at, max: at } : null }} label={`${who}: water temperature by depth, ${points.length} readings down to ${deepest} feet`} /></div>
            <details className="mt-2">
              <summary className="wl-table-toggle wl-glass-control flex min-h-touch cursor-pointer items-center text-ink-2">Show as a table</summary>
              <table className="w-full text-small tabular-nums text-ink-2">
                <caption className="sr-only">Measured temperature by depth</caption>
                <tbody>
                  {points.map((p) => (
                    <tr key={p.depth_ft} className="border-t border-border">
                      <th scope="row" className="py-1 text-left font-normal">{p.depth_ft} ft</th>
                      <td className="py-1 text-right">{p.temp_f} °F</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
