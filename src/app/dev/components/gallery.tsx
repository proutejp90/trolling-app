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
import { ZoneBar } from "@/components/ui/zone-bar";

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
              <TagButton aria-expanded={false}>Lore</TagButton>
              <TagButton tone="warn" aria-expanded={false}>Reports</TagButton>
              <TagButton tone="lume" aria-expanded={false}>Your log</TagButton>
              <span className="self-center"><Chip tone="warn" icon={WifiOff}>Offline</Chip></span>
            </ChipRow>
            {tag ? <p className="text-small text-ink-3">Science: from published research on Great Lakes salmon.</p> : null}
          </div>
        </Zone>

        <Zone label="StatusLight">
          <div className="flex flex-wrap gap-5"><Light status="live" /><Light status="stale" /><Light status="failed" /><Light status="offline" /></div>
        </Zone>
      </main>
    </div>
  );
}
