"use client";

import { CircleCheck, CircleX, Clock, LocateFixed, RefreshCw, WifiOff } from "lucide-react";
import { useState } from "react";
import { Light } from "@/components/status-light";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow, TagButton } from "@/components/ui/chip";
import { Choice } from "@/components/ui/choice";
import { DataField, FieldGrid } from "@/components/ui/data-field";
import { DayStrip } from "@/components/ui/day-strip";
import { Gauge } from "@/components/ui/gauge";
import { List, ListRow, TrailValue } from "@/components/ui/list-row";
import { LurePicture } from "@/components/ui/lure-picture";
import { MutedPanel, Panel, PanelBody, PanelHeader, Zone } from "@/components/ui/panel";
import { SkyKey } from "@/components/ui/sky-icon";
import { ZoneBar } from "@/components/ui/zone-bar";
import { Bars, RankedBars } from "@/components/charts/bars";
import { ChartFrame } from "@/components/charts/frame";
import { HeatGrid } from "@/components/charts/heat-grid";
import { Line } from "@/components/charts/line";
import { Meter } from "@/components/charts/meter";
import { RangeBars } from "@/components/charts/range-bars";
import { everyOther } from "@/lib/chart-math";

// Sample data for the chart pieces. None of it is a real reading.
const TRIPS = [["Sep 5", 6, 1], ["Sep 12", 9, 2], ["Sep 19", 7, 0], ["Sep 26", 10, 4], ["Oct 3", 7, 1], ["Oct 10", 7, 2], ["Oct 14", 8, 3]] as const;
const HOUR = 3_600_000, T0 = Date.UTC(2026, 9, 12, 14);
// 48 hourly water temperatures with four hours missing in the middle: the line must not join across them.
const TEMPS = Array.from({ length: 49 }, (_, h) => ({ x: T0 + h * HOUR, y: h >= 20 && h < 24 ? null : Math.round((58 + Math.sin(h / 7) * 2.2 - h * 0.04) * 10) / 10 }))
  .map((p) => ({ ...p, tap: p.y === null ? "" : `${p.y} °F, ${new Date(p.x).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone: "UTC" })}` }));
const BREAKS = [["Today", 48, 44, 52], ["Thu", 50, 45, 55], ["Fri", 55, 50, 60], ["Sat", 53, 47, 59], ["Sun", 58, 52, 64]] as const;
const DEPTHS = ["30 to 40 ft", "40 to 50 ft", "50 to 60 ft", "60 to 70 ft"], SPEEDS = ["2.0", "2.2", "2.4", "2.6"];
const HEAT = [
  { row: DEPTHS[0]!, col: "2.0", step: 3, text: "3/9", tap: "30 to 40 ft at 2.0 to 2.2 mph: 3 hits in 9 passes, 4.5 h" },
  { row: DEPTHS[0]!, col: "2.2", step: 2, text: "1/3", few: true, tap: "30 to 40 ft at 2.2 to 2.4 mph: 1 hit in 3 passes, 1.5 h. Few passes" },
  { row: DEPTHS[1]!, col: "2.4", step: 1, text: "0/6", tap: "40 to 50 ft at 2.4 to 2.6 mph: 0 hits in 6 passes, 3.0 h" },
  { row: DEPTHS[2]!, col: "2.4", step: 4, text: "4/8", tap: "50 to 60 ft at 2.4 to 2.6 mph: 4 hits in 8 passes, 4.0 h" },
  { row: DEPTHS[3]!, col: "2.4", step: 5, text: "6/14", tap: "60 to 70 ft at 2.4 to 2.6 mph: 6 hits in 14 passes, 7.0 h" },
  { row: DEPTHS[3]!, col: "2.6", step: 5, text: "2/2", few: true, tap: "60 to 70 ft at 2.6 to 2.8 mph: 2 hits in 2 passes, 1.0 h. Few passes" },
];

const DAYS = [["2026-11-29", "Today", "29"], ["2026-11-30", "Mon", "30"], ["2026-12-01", "Tue", "1"], ["2026-12-02", "Wed", "2"], ["2026-12-03", "Thu", "3"], ["2026-12-04", "Fri", "4"], ["2026-12-05", "Sat", "5"]]
  .map(([date, weekday, day]) => ({ date: date!, weekday: weekday!, day: day! }));
const TIMES = [{ value: "first_light", label: "First light" }, { value: "morning", label: "Morning" }, { value: "midday", label: "Midday" }, { value: "evening", label: "Evening" }] as const;
const glow = { look: { base_color: "blue", secondary_color: null, marking: "none", finish_types: ["glow"] }, photo: null };
const ladder = { look: { base_color: "green", secondary_color: null, marking: "ladder", finish_types: ["glow"] }, photo: null };

export function ComponentGallery() {
  const [day, setDay] = useState<string | null>("2026-11-30");
  const [other, setOther] = useState(false);
  const [time, setTime] = useState<(typeof TIMES)[number]["value"] | null>("first_light");
  const [none, setNone] = useState<(typeof TIMES)[number]["value"] | null>(null);
  const [tag, setTag] = useState(false);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-surface-1">
        <div className="mx-auto flex h-topbar max-w-md items-center justify-between gap-3 pl-4 pr-1">
          <span className="text-ui">Waterline components</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-col gap-8 p-4">
        <h1 className="text-title-1">Waterline components</h1>

        <Zone label="DataField and field grid">
          <Panel>
            <FieldGrid cols={2}>
              <DataField size="lg" label="Depth" value="0–30" unit="ft down" />
              <DataField size="lg" label="Speed at the lure" value="2.4–3.0" unit="mph" />
            </FieldGrid>
          </Panel>
          <Panel>
            <FieldGrid cols={3}>
              <DataField label="Water" value="42.1" unit="°F" sub="Muskegon buoy" />
              <DataField label="Waves" value="2.0" unit="ft" sub="1 h ago" />
              <DataField label="Wind" value={null} sub="No station in range"><Chip tone="warn" icon={Clock}>No reading</Chip></DataField>
            </FieldGrid>
          </Panel>
          <Panel>
            <FieldGrid cols={4}>
              <DataField size="sm" label="Sunrise" value="7:52" unit="AM" />
              <DataField size="sm" label="Sunset" value="5:11" unit="PM" />
              <DataField size="sm" label="Lines" value={4} />
              <DataField size="sm" label="Break" value={62} unit="ft" />
            </FieldGrid>
          </Panel>
          <Panel><FieldGrid cols={2}><DataField size="xl" label="Spread speed" value="2.8" unit="mph" sub="One per screen" /><DataField label="On" value={4} unit="lines" /></FieldGrid></Panel>
        </Zone>

        <Zone label="Gauge">
          <Panel>
            <PanelBody className="flex items-center gap-4">
              <Gauge label="Speed" range={{ min: 2.4, max: 3.0 }} unit="mph at lure" describe="Run the spread at 2.4 to 3.0 miles per hour, on a scale of 1 to 4" />
              <div className="grid gap-2">
                <span className="wl-label">Run the whole spread</span>
                <span className="text-ui font-medium text-ink-2">on 4 lines. Speed at the lure can differ from your GPS.</span>
                <span><Chip tone="alert" icon={CircleX}>Low confidence</Chip></span>
              </div>
            </PanelBody>
          </Panel>
          <Panel>
            <PanelBody className="flex items-center gap-4">
              <Gauge label="Speed" range={{ min: 2.2, max: 2.2 }} unit="mph at lure" describe="Run the spread at 2.2 miles per hour, on a scale of 1 to 4" />
              <span className="text-small text-ink-2">A single value draws as a short arc.</span>
            </PanelBody>
          </Panel>
        </Zone>

        <Zone label="ZoneBar">
          <Panel>
            <PanelBody className="grid gap-6">
              <ZoneBar
                label="Depth bands" marker={30} describe="Depth bands: warmer water 0 to 20 feet, target 20 to 45 feet, colder water below 45 feet. Lure at 30 feet."
                bands={[{ kind: "warm", label: "Warm 0–20", from: 0, to: 20 }, { kind: "target", label: "Target 20–45 ft", from: 20, to: 45 }, { kind: "cold", label: "Cold 45+", from: 45, to: 100 }]}
              />
              <ZoneBar
                label="Two bands, no marker" describe="Depth bands: target 0 to 30 feet, colder water below 30 feet."
                bands={[{ kind: "target", label: "Target 0–30 ft", from: 0, to: 30 }, { kind: "cold", label: "Cold 30+", from: 30, to: 90 }]}
              />
            </PanelBody>
          </Panel>
        </Zone>

        <Zone label="Panel">
          <Panel>
            <PanelHeader title="Spoon" right={<Chip>4 lines</Chip>} />
            <FieldGrid cols={2}><DataField label="Depth" value="0–30" unit="ft" /><DataField label="Speed" value="2.4–3.0" unit="mph" /></FieldGrid>
          </Panel>
          <Panel><PanelHeader title="On the water" right={<Chip tone="lume" icon={CircleCheck}>Done</Chip>} /><PanelBody>A panel with a header strip and a padded body.</PanelBody></Panel>
          <MutedPanel className="text-small text-ink-2">Speeds are speed at the lure, which can differ from the speed your GPS shows.</MutedPanel>
        </Zone>

        <Zone label="ListRow">
          <Panel>
            <List>
              <ListRow rank={1} lead={<LurePicture picture={glow} size={44} />} title="Blue glow" chips={<Chip tone="lume">Top pick</Chip>} sub="Mini spoon" />
              <ListRow rank={2} lead={<LurePicture picture={ladder} size={44} />} title="Glow ladderback with a long name that wraps onto a second line" chips={<><Chip kind="source">Glow</Chip><Chip kind="source" tone="lume">House brand</Chip><Chip>+2</Chip></>} sub="House plug, small" />
              <ListRow title="Muskegon Buoy" chips={<Chip tone="lume" icon={CircleCheck}>Used for water</Chip>} sub="1 h ago · NDBC" trail={<TrailValue value="42.1" unit="°F" sub="10.2 mi" />} />
              <ListRow title="Ludington" sub="Oct 14, 2026 · 3 passes, 1 hit" onOpen={() => undefined} openLabel="Open the Ludington trip of October 14" />
            </List>
          </Panel>
        </Zone>

        <Zone label="Button">
          <Button variant="primary">Show setup</Button>
          <div className="flex flex-wrap gap-3">
            <Button><LocateFixed aria-hidden="true" />Use my location</Button>
            <Button><RefreshCw aria-hidden="true" />Refresh</Button>
            <Button variant="quiet">View conditions</Button>
            <Button variant="danger">End trip</Button>
          </div>
          <Button disabled>Answer the question to continue</Button>
          <Button variant="primary" disabled>Pick a line to start</Button>
          <Button size="touch-lg">Secondary at 56px</Button>
          <Button size="touch-xl">Probe, at 72px</Button>
        </Zone>

        <Zone label="ChoiceTile">
          <Panel><PanelBody><Choice legend="Time on the water" options={TIMES} value={time} onChange={setTime} /></PanelBody></Panel>
          <Panel><PanelBody><Choice legend="Nothing chosen yet" hint="Never preselect a value the angler did not give." options={TIMES.slice(0, 3)} value={none} onChange={setNone} /></PanelBody></Panel>
        </Zone>

        <Zone label="DayStrip">
          <DayStrip days={DAYS} value={day} other={other} onChange={(d) => { setDay(d); setOther(false); }} onOther={() => setOther(true)} />
          <p className="text-small text-ink-2">{other ? "Other: the date field shows in place of a chosen day." : `Chosen: ${day}`}</p>
        </Zone>

        <Zone label="Chip">
          <ChipRow><Chip tone="alert" icon={CircleX}>Low confidence</Chip><Chip tone="warn" icon={Clock}>Buoy 7 h old</Chip><Chip tone="lume">Top pick</Chip><Chip>4 lines</Chip><Chip tone="sonar">Measured</Chip></ChipRow>
          <ChipRow><Chip kind="source" tone="sonar">Water 42 °F · buoy</Chip><Chip kind="source">Wind calm · you</Chip><Chip kind="source" tone="warn">Depth · month default</Chip></ChipRow>
          <div>
            <ChipRow>
              <TagButton tone="sonar" aria-expanded={tag} onClick={() => setTag(!tag)}>Science</TagButton>
              <TagButton aria-expanded={false}>Experience</TagButton>
              <TagButton tone="warn" aria-expanded={false}>Reports</TagButton>
              <TagButton tone="lume" aria-expanded={false}>Your log</TagButton>
              <span className="self-center"><Chip tone="warn" icon={WifiOff}>Offline</Chip></span>
            </ChipRow>
            {tag ? <p className="text-small text-ink-3">Science: from published research on Great Lakes salmon.</p> : null}
          </div>
        </Zone>

        {/* The chart pieces (docs/DATA-VIZ.md, Part A). Sample data throughout. */}
        <div data-charts className="flex flex-col gap-8">
          <Zone label="Viz ramp and hatch">
            <Panel><PanelBody className="flex flex-col gap-3">
              <div className="grid grid-cols-5 gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => <span key={n} className="flex h-12 items-center justify-center rounded-sm" style={{ background: `var(--viz-${n})` }}><span className="viz-pill">viz-{n}</span></span>)}
                {[1, 2, 3, 4, 5].map((n) => <span key={n} className="viz-hatch flex h-12 items-center justify-center rounded-sm" style={{ ["--hatch" as string]: `var(--viz-${n})` }}><span className="viz-pill">few</span></span>)}
              </div>
              <p className="text-small text-ink-2">Least to most, one hue. The second row is the hatch for a small sample: a 6px stripe of the step and surface-2.</p>
            </PanelBody></Panel>
          </Zone>

          <Zone label="ChartFrame and Axis">
            <Panel><PanelBody>
              <ChartFrame title="An empty chart" source="Your log · 0 passes" empty="No passes logged yet"><span /></ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="Bars">
            <Panel><PanelBody>
              <ChartFrame
                title="Season at a glance" hint="Tap a column" source="Your log · 7 trips · 54 passes · 13 hits"
                table={{ caption: "Passes and hits by trip", head: ["Trip", "Passes", "Hits"], rows: TRIPS.map(([d, p, h]) => [d, p, h]) }}
              >
                <Bars
                  label="Passes and hits by trip" step={2} xLabels={everyOther(TRIPS.map(([d]) => d))}
                  items={TRIPS.map(([d, p, h], i) => ({ key: d, label: d, value: p, inner: h, tap: `${d}: ${p} passes, ${h} ${h === 1 ? "hit" : "hits"}`, ...(i === TRIPS.length - 1 ? { mark: `${h}/${p}` } : {}) }))}
                />
                <p className="flex gap-4 text-small text-ink-2">
                  <span className="flex items-center gap-1"><i aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-viz-2" />Passes</span>
                  <span className="flex items-center gap-1"><i aria-hidden="true" className="inline-block h-3 w-1.5 rounded-sm bg-viz-5" />Hits</span>
                </p>
              </ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="RankedBars">
            <Panel><PanelBody>
              <ChartFrame title="Hits per hour by lure type" source="Your log · 54 passes" table={{ caption: "Hits per hour by lure type", head: ["Lure type", "Hits", "Passes", "Hours", "Hits per hour"], rows: [["Flasher and fly", 9, 31, 14.5, 0.62], ["Spoon", 3, 19, 9.5, 0.32], ["Plug", 1, 4, 2, 0.5]] }}>
                <RankedBars
                  label="Hits per hour by lure type"
                  items={[
                    { key: "ff", label: "Flasher and fly · 9 hits in 31 passes, 14.5 h", value: 0.62, figure: "0.62 / h", tap: "0.62 hits per hour: 9 hits in 31 passes, 14.5 h" },
                    { key: "plug", label: "Plug · 1 hit in 4 passes, 2.0 h", value: 0.5, few: true, figure: "0.50 / h", tap: "0.50 hits per hour: 1 hit in 4 passes, 2.0 h. Few passes" },
                    { key: "spoon", label: "Spoon · 3 hits in 19 passes, 9.5 h", value: 0.32, figure: "0.32 / h", tap: "0.32 hits per hour: 3 hits in 19 passes, 9.5 h" },
                  ]}
                />
              </ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="RangeBars">
            <Panel><PanelBody>
              <ChartFrame title="Speed by lure type" source="From the rules for this spread" table={{ caption: "Speed at the lure by lure type", head: ["Lure type", "From, mph", "To, mph"], rows: [["Spoon", 2.4, 3.2], ["Flasher and fly", 1.8, 3.0], ["Plug", 2.0, 3.4]] }}>
                <RangeBars
                  label="Speed at the lure by lure type" unit="mph" band={{ min: 2.4, max: 3.0 }} bandLabel="Whole spread 2.4–3.0 mph"
                  rows={[{ key: "spoon", label: "Spoon", min: 2.4, max: 3.2, tap: "Spoon: 2.4 to 3.2 mph at the lure" }, { key: "ff", label: "Flasher and fly", min: 1.8, max: 3.0, tap: "Flasher and fly: 1.8 to 3.0 mph at the lure" }, { key: "plug", label: "Plug", min: 2.0, max: 3.4, tap: "Plug: 2.0 to 3.4 mph at the lure" }]}
                />
              </ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="Line">
            <Panel><PanelBody className="flex flex-col gap-6">
              <ChartFrame title="Water temperature" source="Sample Buoy, NDBC · measured · updated 1 h ago" table={{ caption: "Water temperature by hour", head: ["Hour", "°F"], rows: TEMPS.filter((_, i) => i % 6 === 0).map((p) => [new Date(p.x).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone: "UTC" }), p.y]) }}>
                <Line
                  label="Water temperature, last 48 hours, with four hours missing" points={TEMPS} maxGap={HOUR * 1.5} format={(v) => `${v}°`}
                  xTicks={[0, 12, 24, 36, 48].map((h) => ({ x: T0 + h * HOUR, label: h === 48 ? "Now" : `${48 - h} h ago` }))}
                />
              </ChartFrame>
              <ChartFrame title="Break depth, coming days" source="NOAA lake model, mid point. Today modeled; later days forecast." table={{ caption: "Break depth by day", head: ["Day", "Middle, ft", "From, ft", "To, ft"], rows: BREAKS.map((b) => [...b]) }}>
                <Line
                  label="Break depth for today and four forecast days, deeper is lower" invert unit="FT" mark={2} endLabel={false} yStep={10}
                  points={BREAKS.map(([d, mid, lo, hi], i) => ({ x: i, y: mid, lo, hi, tap: `${d}: break ${lo} to ${hi} ft` }))} xTicks={BREAKS.map(([d], i) => ({ x: i, label: d }))}
                />
              </ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="HeatGrid">
            <Panel><PanelBody>
              <ChartFrame title="Depth and speed that produced hits" hint="Tap a cell" source="Your log · 42 passes" table={{ caption: "Hits and passes by depth and speed", head: ["Depth", "Speed, mph", "Hits/passes"], rows: HEAT.map((c) => [c.row, c.col, c.text]) }}>
                <HeatGrid label="Hits per hour by depth and speed" rowTitle="Depth" colTitle="Speed at the lure, mph, from" rows={DEPTHS} cols={SPEEDS} cells={HEAT} />
              </ChartFrame>
            </PanelBody></Panel>
          </Zone>

          <Zone label="Meter">
            <Panel><PanelBody className="flex flex-col gap-4">
              <Meter label="Grand Haven" value={14} max={20} figure="14 of 20 passes" sub="6 more passes before your own results count here" />
              <Meter label="Ludington" value={22} max={20} figure="22 of 20 passes" done doneText="Your own results count here" />
              <Meter label="Muskegon" value={0} max={20} figure="0 of 20 passes" sub="20 more passes before your own results count here" />
            </PanelBody></Panel>
          </Zone>
        </div>

        {/* Waterline 2 (docs/WATERLINE-2.md): glass at Night, flat in Day and Red light. The scene sits behind, so there is something to blur. */}
        <Zone label="Glass">
          <div data-glass-demo className="rounded-lg p-3" style={{ background: "var(--scene)" }}>
            <div className="wl-panel wl-glass-panel" data-glass="panel">
              <div className="wl-panel-body flex flex-col gap-3">
                <p className="text-ink-2">A section panel. Text on it is ink, ink-2 or ink-3.</p>
                <div className="wl-glass-inner p-3" data-glass="inner">
                  <span className="wl-label" data-glass-label>Label on inner glass</span>
                  <p className="text-small text-ink-2" data-glass-text>Small text on inner glass is ink-2.</p>
                </div>
                <ChipRow><span className="wl-chip wl-glass-control" data-glass="control">Control</span><span className="wl-chip wl-glass-control"><span className="wl-ember-dot" aria-hidden="true" />Your time 6–10 AM</span></ChipRow>
              </div>
            </div>
          </div>
        </Zone>

        <Zone label="Ember marks">
          <Panel><PanelBody className="flex flex-col gap-3">
            <p className="text-small text-ink-2">Ember means &ldquo;this is yours&rdquo;. It is only ever one of these.</p>
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-2 text-small"><span className="wl-ember-dot" data-ember="dot" aria-hidden="true" />Dot</span>
              <span className="flex w-24 flex-col gap-1 text-small"><span className="wl-ember-bar" data-ember="bar" aria-hidden="true" />Bar</span>
              <span className="flex flex-col items-center gap-1"><span className="font-data text-label-sm text-ink-2">7 AM</span><span className="wl-ember-underline" data-ember="underline" aria-hidden="true" /></span>
              <span className="font-data text-label-sm uppercase text-ember-text" data-ember="word">Your time</span>
              <Chip tone="ember">Your log</Chip>
            </div>
          </PanelBody></Panel>
        </Zone>

        <Zone label="Sky icons">
          <SkyKey />
        </Zone>

        <Zone label="StatusLight">
          <div className="flex flex-wrap gap-5"><Light status="live" /><Light status="model" /><Light status="stale" /><Light status="failed" /><Light status="offline" /></div>
        </Zone>
      </main>
    </div>
  );
}
