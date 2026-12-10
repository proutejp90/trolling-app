"use client";

import { Disclosure } from "@/components/ui/motion";
import { Anchor, BarChart3, ChevronRight, Database, Download, Fish, Lock, NotebookPen, Pin, Route, Thermometer, Waves } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChartFrame } from "@/components/charts/frame";
import { Button } from "@/components/ui/button";
import { LurePicture } from "@/components/ui/lure-picture";
import { MutedPanel } from "@/components/ui/panel";
import { fishColor } from "@/lib/fish";
import { noteEdit, passEdit, probeEdit } from "@/lib/log-edit";
import {
  depthBand, gridColor, lastTrip, noteWhere, notesOrder, passesByTrip, podium, portGrid, portsByPasses, ringState, seasonBar, speciesWord, speedBand, statsSeason, tripTotals, typeBar,
  type TripTotal,
} from "@/lib/log-screens";
import { portView, type DataNote, type DataPass } from "@/lib/log-stats";
import type { Catalog } from "@/lib/log-store";
import { TYPE_NAME } from "@/lib/reasons";
import { tripDay } from "@/lib/sign-in";
import { accessToken } from "@/lib/supabase";
import type { Look } from "@/lib/swatch";
import { queue, type LogState } from "@/lib/trip";
import { ChoicesSwitch, DeletePanel } from "./account";
import { Back, NoteEditor, PassEditor, ProbeEditor, useUndoDelete, type AccountProps, type Loaded } from "./history";
import { RecapSetting } from "./recap";
import { MoreMenu, Ring } from "./trip-parts";
import { SharingCard, useSharing } from "../catches/sharing";

type Apply = (step: (s: LogState) => LogState) => void;
type Patch = (change: (d: Loaded) => Loaded) => void;
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dayTime = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const typeName = (t: string) => (TYPE_NAME as Record<string, string>)[t] ?? t;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const OUTCOME_WORD: Record<string, string> = { landed: "Landed", lost: "Lost", hit: "Hit", no_hit: "No hit" };
const year = () => new Date().getFullYear();

/** The drawn colour of a lure the catalog knows, for its picture. */
function lookFor(catalog: Catalog | null, lureId: string | null, finishId: string | null): Look | null {
  if (!lureId || !catalog) return null;
  const lure = catalog.lures.find((l) => l.id === lureId);
  return (finishId ? lure?.finishes.find((f) => f.id === finishId)?.look : null) ?? lure?.finishes.find((f) => f.look)?.look ?? null;
}
function Pic({ look, size = 36 }: { look: Look | null; size?: number }) {
  return look ? <LurePicture picture={{ look, photo: null }} size={size} /> : <span className="lg-pic-none" style={{ width: size, height: size }} aria-hidden="true"><Fish size={18} strokeWidth={2} /></span>;
}
function Square({ species }: { species: string | null }) {
  return <i className="lg-square" style={{ background: fishColor(species ?? "") ?? "var(--ink-3)" }} aria-hidden="true" />;
}

/** A screen's head: Back, the title (focused when the screen opens), its line, and anything on the right. */
function PageHead({ title, sub, onBack, backLabel, right }: { title: string; sub?: ReactNode; onBack?: () => void; backLabel?: string; right?: ReactNode }) {
  return (
    <>
      {onBack ? <Back onBack={onBack} label={backLabel} /> : null}
      <div className="lg-head">
        <div className="min-w-0">
          <h2 className="text-title-2" tabIndex={-1}>{title}</h2>
          {sub ? <p className="text-small text-ink-2">{sub}</p> : null}
        </div>
        {right}
      </div>
    </>
  );
}
/** A section label: 13px caps in ink-3, with its count on the right. */
const Label = ({ children, count, id }: { children: ReactNode; count?: ReactNode; id?: string }) => <div className="lg-label"><h3 id={id}>{children}</h3>{count !== undefined ? <span>{count}</span> : null}</div>;
/** A cell of a three-cell bar: label, value. */
const Cell = ({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) => (
  <div className="lg-span-2 lg-cell"><span className="lg-cell-label">{label}</span><span className="lg-cell-value">{children}</span>{sub}</div>
);

// ---- Your log ----

export function YourLog({ data, catalog, email, syncLine, status, onStart, onNote, onStats, onData, onTrip, onAllTrips, onSignOut }: {
  data: Loaded; catalog: Catalog | null; email: string | null; syncLine: string; status: ReactNode;
  onStart: () => void; onNote: () => void; onStats: () => void; onData: () => void; onTrip: (id: string) => void; onAllTrips: () => void; onSignOut: () => void;
}) {
  const totals = tripTotals(data);
  const last = totals.find((t) => t.trip.ended_at) ?? totals[0] ?? null;
  const earlier = totals.filter((t) => t !== last);
  return (
    <>
      <div className="lg-head">
        <div className="min-w-0">
          <h2 className="text-title-2">{year()} season</h2>
          <p className="text-small text-ink-2">{plural(totals.length, "trip")} · {syncLine}</p>
        </div>
        <MoreMenu title="Your account" items={[{ key: "who", label: email ? `Signed in as ${email}` : "Signed in", note: true }, { key: "boat", label: "My boat", onSelect: () => window.location.assign("/boat") }, { key: "out", label: "Sign out", onSelect: onSignOut }]} />
      </div>
      <Button variant="primary" onClick={onStart}>Start a trip</Button>
      <div className="lg-grid">
        <Button className="lg-span-2 lg-icon-btn" onClick={onNote}><NotebookPen aria-hidden="true" /> Note</Button>
        <Button className="lg-span-2 lg-icon-btn" onClick={onStats}><BarChart3 aria-hidden="true" /> Stats</Button>
        <Button className="lg-span-2 lg-icon-btn" onClick={onData}><Database aria-hidden="true" /> My data</Button>
      </div>
      {status}
      {last ? <LastTrip data={data} total={last} catalog={catalog} onOpen={() => onTrip(last.id)} /> : <MutedPanel><p className="text-ink-2">No trips logged yet.</p></MutedPanel>}
      {totals.length ? <SeasonCard totals={totals} /> : null}
      {earlier.length ? (
        <section aria-labelledby="earlier-trips" className="flex flex-col gap-3">
          <Label id="earlier-trips" count={earlier.length}>Earlier trips</Label>
          {earlier.slice(0, 5).map((t) => <TripCard key={t.id} total={t} onOpen={() => onTrip(t.id)} />)}
          {totals.length > 6 ? <Button onClick={onAllTrips}>All {totals.length} trips</Button> : null}
        </section>
      ) : null}
    </>
  );
}

function LastTrip({ data, total, catalog, onOpen }: { data: Loaded; total: TripTotal; catalog: Catalog | null; onOpen: () => void }) {
  const t = total.trip;
  const where = lastTrip(data, t.id);
  return (
    <section className="lg-card" aria-labelledby="last-trip">
      <div className="lg-card-pad">
        <p className="lg-kicker">Last trip</p>
        <h3 id="last-trip" className="text-title-2">{t.port}, {shortDay(t.started_at)}</h3>
        <p className="text-small text-ink-2">{clock(t.started_at)}{t.ended_at ? ` to ${clock(t.ended_at)}` : ", not ended"}{t.clarity ? ` · ${t.clarity[0]!.toUpperCase()}${t.clarity.slice(1)} water` : ""}</p>
      </div>
      <div className="lg-grid lg-card-grid">
        <Cell label="Passes"><b className="font-data">{total.passes}</b></Cell>
        <Cell label="Hits"><b className="font-data">{total.hits}</b></Cell>
        <Cell label="Landed"><b className="font-data">{total.landed}</b></Cell>
      </div>
      {where.fish.length ? (
        <div className="lg-card-pad lg-rule">
          <div className="lg-label"><h4>Where they were</h4>{where.summary ? <span className="lg-sonar">{where.summary}</span> : null}</div>
          <WaterColumn fish={where.fish} brk={where.break_ft} />
        </div>
      ) : null}
      {where.caught.length ? (
        <div className="lg-rule">
          <div className="lg-card-pad lg-label"><h4>What caught fish</h4></div>
          <ul className="lg-rows">
            {where.caught.map((p) => (
              <li key={p.id} className="lg-row lg-grid">
                <span className="lg-span-1"><Pic look={lookFor(catalog, p.lure_id, p.finish_id)} /></span>
                <span className="lg-span-4 min-w-0">
                  <span className="lg-row-title"><Square species={p.species} />{speciesWord(p.species)}<span className="text-ink-3"> · {clock(p.hit_at ?? p.ended_at)}</span></span>
                  <span className="lg-row-sub">{[p.lure_name ?? typeName(p.lure_type), p.finish_name].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="lg-span-1 lg-row-end font-data">{p.lure_depth_ft ?? "—"} ft</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="lg-card-pad lg-rule"><Button className="w-full" onClick={onOpen}>Open this trip</Button></div>
    </section>
  );
}

/** Where the fish were: depth down the side, the break as a dashed sonar line, each fish at its depth. */
function WaterColumn({ fish, brk }: { fish: { id: string; depth: number; outcome: string; species: string | null; label: string }[]; brk: number | null }) {
  const W = 360, H = 168, top = 10, bottom = H - 10;
  const deepest = Math.max(...fish.map((f) => f.depth), brk ?? 0);
  const max = Math.max(40, Math.ceil((deepest + 10) / 20) * 20);
  const y = (d: number) => top + (d / max) * (bottom - top);
  const ticks = Array.from({ length: max / 20 + 1 }, (_, i) => i * 20);
  const grad = `wc-${fish[0]!.id.replace(/[^a-zA-Z0-9]/g, "")}`;
  // The same fish at the same depth is one mark with a count. Marks go in three columns, shallowest first, each in the
  // first column whose last label is clear of it; with none clear, the label steps down under the last one.
  const merged = new Map<string, { id: string; outcome: string; species: string | null; label: string; depth: number; count: number }>();
  for (const f of fish) { const key = f.label; const m = merged.get(key); if (m) m.count++; else merged.set(key, { ...f, count: 1 }); }
  const lastY = [-Infinity, -Infinity, -Infinity];
  const marks = [...merged.values()].sort((a, b) => a.depth - b.depth).map((m) => {
    const cy = y(m.depth);
    let col = lastY.findIndex((ly) => cy - ly >= 15);
    if (col < 0) col = lastY.indexOf(Math.min(...lastY));
    const ly = Math.max(cy, lastY[col]! + 15);
    lastY[col] = ly;
    return { ...m, cy, ly, x: 62 + col * 102 };
  });
  return (
    <svg className="lg-column" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Where they were: ${fish.map((f) => `${f.label} ft`).join(", ")}${brk !== null ? `. Break at ${brk} ft.` : "."}`}>
      <defs><linearGradient id={grad} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--zone-warm)" /><stop offset="1" stopColor="var(--zone-cold)" /></linearGradient></defs>
      <rect x="40" y={top} width="4" height={bottom - top} rx="2" fill={`url(#${grad})`} />
      {ticks.map((d) => <text key={d} x="32" y={y(d) + 4} textAnchor="end" fontSize="12" fill="var(--ink-3)">{d}</text>)}
      {brk !== null ? (
        <g>
          <line x1="48" x2={W - 4} y1={y(brk)} y2={y(brk)} stroke="var(--sonar)" strokeWidth="1.5" strokeDasharray="5 4" />
          <text x={W - 4} y={y(brk) - 4} textAnchor="end" fontSize="12" fill="var(--on-glass-sonar, var(--sonar))">Break {brk} ft</text>
        </g>
      ) : null}
      {marks.map((m) => (
        <g key={m.id} data-fish={m.outcome}>
          {m.outcome === "landed" ? <circle cx={m.x} cy={m.cy} r="6" fill={fishColor(m.species ?? "") ?? "var(--ink-2)"} /> : <line x1={m.x - 6} x2={m.x + 6} y1={m.cy} y2={m.cy} stroke="var(--ink-2)" strokeWidth="2.5" strokeLinecap="round" />}
          <text x={m.x + 10} y={m.ly + 4} fontSize="12" fill="var(--ink)">{m.label}{m.count > 1 ? ` ×${m.count}` : ""}</text>
        </g>
      ))}
    </svg>
  );
}

function SeasonCard({ totals }: { totals: TripTotal[] }) {
  const s = seasonBar(totals);
  const most = Math.max(1, ...s.hits.map((h) => h.hits));
  return (
    <section className="lg-card" aria-labelledby="season">
      <div className="lg-card-pad">
        <ChartFrame title="Season" source={`Your log · ${plural(s.trips, "trip")}`} table={{ caption: "Hits and landed fish by trip", head: ["Trip", "Passes", "Hits", "Landed"], rows: [...totals].reverse().map((t) => [`${t.trip.port}, ${shortDay(t.trip.started_at)}`, t.passes, t.hits, t.landed]) }}>
          <span id="season" className="sr-only">Season</span>
          <div className="lg-grid lg-season">
            <Cell label="Hits" sub={<span className="lg-minibars" aria-hidden="true">{s.hits.map((h) => <i key={h.id} style={{ height: `${Math.max(2, (h.hits / most) * 100)}%` }} />)}</span>}><b className="font-data">{s.hitsTotal}</b></Cell>
            <Cell label="Landed" sub={<span className="lg-split" aria-hidden="true">{s.landed.map((l) => <i key={l.species} style={{ flexGrow: l.count, background: fishColor(l.species) ?? "var(--ink-3)" }} />)}{s.landed.length ? null : <i className="lg-split-none" />}</span>}><b className="font-data">{s.landedTotal}</b></Cell>
            <Cell label="Hit rate" sub={<span className="lg-rate" aria-hidden="true"><i style={{ width: `${(s.rate ?? 0) * 100}%` }} /></span>}><b className="font-data">{s.rate === null ? "—" : Math.round(s.rate * 100)}</b>{s.rate === null ? null : "%"}</Cell>
          </div>
          <p className="text-small text-ink-2">{s.sentence}</p>
        </ChartFrame>
      </div>
    </section>
  );
}

/** An earlier trip: port, date and passes, a square a landed fish, and its hits on the right. */
function TripCard({ total, onOpen }: { total: TripTotal; onOpen: () => void }) {
  const t = total.trip;
  return (
    <button type="button" className="lg-card lg-trip-card lg-grid" onClick={onOpen} aria-label={`Trip at ${t.port}, ${tripDay(t.started_at)}, ${plural(total.passes, "pass", "passes")}, ${plural(total.hits, "hit")}`}>
      <span className="lg-span-5 min-w-0">
        <span className="lg-row-title">{t.port}</span>
        <span className="lg-row-sub">{shortDay(t.started_at)} · {plural(total.passes, "pass", "passes")}</span>
        <span className="lg-squares">{total.squares.map((sp, i) => <Square key={i} species={sp} />)}<span className="text-small text-ink-2">{total.landed ? `${total.landed} landed` : "No fish"}</span></span>
      </span>
      <span className={`lg-span-1 lg-row-end${total.hits ? "" : " text-ink-3"}`}><b className="font-data text-title-2">{total.hits}</b><span className="text-small">{total.hits === 1 ? "hit" : "hits"}</span></span>
    </button>
  );
}

export function TripsPage({ data, onBack, onTrip }: { data: Loaded; onBack: () => void; onTrip: (id: string) => void }) {
  const totals = tripTotals(data);
  return (
    <>
      <PageHead title="Trips" sub={plural(totals.length, "trip")} onBack={onBack} />
      {totals.length ? totals.map((t) => <TripCard key={t.id} total={t} onOpen={() => onTrip(t.id)} />) : <MutedPanel><p className="text-ink-2">No trips logged yet.</p></MutedPanel>}
    </>
  );
}

// ---- Stats ----

export function StatsPage({ data, catalog, onBack }: { data: Loaded; catalog: Catalog | null; onBack: () => void }) {
  const ports = portsByPasses(data.passes);
  const [picked, setPort] = useState<string | null>(null);
  const port = picked && ports.includes(picked) ? picked : ports[0] ?? null;
  const season = statsSeason(data);
  return (
    <>
      <PageHead title="Stats" sub={`Your own log · ${year()} season`} onBack={onBack} />
      {data.passes.length === 0 || !port ? <MutedPanel><p className="text-ink-2">No passes logged yet. Stats appear after your first trip.</p></MutedPanel> : (
        <>
          <section className="lg-card" aria-label="Season">
            <div className="lg-grid lg-card-grid">
              <Cell label="Passes"><b className="font-data">{season.passes}</b></Cell>
              <Cell label="Hours"><b className="font-data">{season.hours.toFixed(1)}</b></Cell>
              <Cell label="Hits per hour"><b className="font-data">{season.perHour === null ? "—" : season.perHour.toFixed(2)}</b></Cell>
            </div>
            <p className="lg-card-pad lg-rule text-small text-ink-2">{season.sentence}</p>
          </section>
          <div role="radiogroup" aria-label="Port" className="lg-segments">
            {ports.map((p) => <button key={p} type="button" role="radio" aria-checked={p === port} className={`lg-segment${p === port ? " lg-segment-on" : ""}`} onClick={() => setPort(p)}>{p}</button>)}
          </div>
          <PortStats key={port} data={data} port={port} catalog={catalog} />
        </>
      )}
    </>
  );
}

function PortStats({ data, port, catalog }: { data: Loaded; port: string; catalog: Catalog | null }) {
  const view = portView(data.passes, port, data.min_personal_passes);
  const grid = portGrid(data.passes, port);
  const top = podium(data.passes, port);
  const types = typeBar(data.passes, port);
  // The winner stands in the middle, raised; second on its left, third on its right.
  const stand = top.length === 3 ? [top[1]!, top[0]!, top[2]!] : top.length === 2 ? [top[1]!, top[0]!] : top;
  return (
    <div className="m-tab-content flex flex-col gap-3">
      <section className="lg-card" aria-labelledby="port-worked">
        <div className="lg-card-pad">
          <h3 id="port-worked" className="text-title-2">{view.best ? `What has worked at ${port}` : `At ${port}`}</h3>
          <p className="text-small text-ink-2">{plural(grid.passes, "pass", "passes")} · {plural(grid.hits, "hit")} · {plural(grid.trips, "trip")}</p>
        </div>
        <div className="lg-card-pad lg-rule">
          {view.best && grid.cells.length ? (
            <ChartFrame title="Depth by speed" hint="Hits of passes" source={`Your log · ${plural(grid.passes, "pass", "passes")} at ${port}`}
              table={{ caption: `Hits and passes by depth and speed at ${port}`, head: ["Depth", "Speed", "Hits", "Passes"], rows: grid.cells.map((c) => [depthBand(c.depth), speedBand(c.speed), c.hits, c.passes]) }}>
              <div className="lg-boxes" style={{ gridTemplateColumns: `36px repeat(${grid.speeds.length}, minmax(0, 1fr))` }} role="table" aria-label={`Depth by speed at ${port}`}>
                <div role="row" className="contents"><span role="columnheader" className="lg-box-axis"><span className="sr-only">Depth</span></span>{grid.speeds.map((s) => <span key={s} role="columnheader" className="lg-box-axis">{s.toFixed(1)}</span>)}</div>
                {grid.depths.map((d) => (
                  <div key={d} role="row" className="contents">
                    <span role="rowheader" className="lg-box-axis lg-box-depth">{d}</span>
                    {grid.speeds.map((s) => {
                      const c = grid.cells.find((x) => x.depth === d && x.speed === s);
                      if (!c) return <span key={s} role="cell" className="lg-box lg-box-empty"><span className="sr-only">No passes</span></span>;
                      const colour = gridColor(c.hits, c.passes);
                      const best = grid.best === c;
                      return (
                        <span key={s} role="cell" className={`lg-box${colour ? " lg-box-hit" : ""}${best ? " lg-box-best" : ""}`} style={colour ? { background: colour } : undefined} data-best={best ? "" : undefined}
                          aria-label={`${depthBand(d)} at ${speedBand(s)}: ${plural(c.hits, "hit")} of ${plural(c.passes, "pass", "passes")}`}>
                          <b>{c.hits}</b><small>of {c.passes}</small>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <p className="lg-box-axis-title text-small text-ink-3">Depth, ft, down the side · speed, mph, across</p>
              <div className="lg-legend">
                <span className="lg-legend-none" aria-hidden="true"><i className="lg-box-empty" />No hits</span>
                <span className="lg-legend-ramp"><span className="lg-legend-title">Hit rate<span className="sr-only">: a box's colour, from 0% to 50% and above</span></span><i aria-hidden="true" /><span aria-hidden="true"><b>0%</b><b>25%</b><b>50%+</b></span></span>
              </div>
              {grid.bestLine ? <p className="text-ui">{grid.bestLine}</p> : null}
            </ChartFrame>
          ) : view.best ? <p className="text-ink-2">No passes with a depth and speed logged at {port}.</p>
            : <p className="text-ink-2">{view.needed} more {view.needed === 1 ? "pass" : "passes"} at {port} before this shows. It waits for {data.min_personal_passes}, so one good day does not pass for a pattern.</p>}
        </div>
      </section>
      {top.length ? (
        <section className="lg-card" aria-labelledby="top-lures">
          <div className="lg-card-pad"><Label id="top-lures">Top lures here</Label></div>
          <ol className="lg-grid lg-podium">
            {stand.map((l) => {
              const place = top.indexOf(l) + 1;
              return (
                <li key={l.key} className={`lg-span-2 lg-step lg-step-${place}`}>
                  <span className={`lg-step-pic${place === 1 ? " lg-glow" : ""}`}><Pic look={lookFor(catalog, l.lure_id, l.finish_id)} size={place === 1 ? 52 : 44} /></span>
                  <span className="lg-step-name">{l.name}</span>
                  <span className="lg-step-block"><span className="sr-only">Place {place}: </span><b className="font-data">{l.hits}</b><span>{l.hits === 1 ? "hit" : "hits"}</span><small>{plural(l.passes, "pass", "passes")}</small></span>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
      {types.rows.length ? (
        <section className="lg-card" aria-labelledby="by-type">
          <div className="lg-card-pad">
            <ChartFrame title="Hits by lure type" hint={`${plural(types.total, "hit")} here`} source={`Your log · ${port}`} table={{ caption: `Hits by lure type at ${port}`, head: ["Lure type", "Hits", "Passes"], rows: types.rows.map((r) => [r.name, r.hits, r.passes]) }}>
              <span id="by-type" className="sr-only">Hits by lure type</span>
              <span className="lg-stack" aria-hidden="true">{types.rows.map((r, i) => <i key={r.key} style={{ flexGrow: r.hits, background: `var(--viz-${Math.max(1, 5 - i)})` }} />)}</span>
              <ul className="lg-type-rows">
                {types.rows.map((r, i) => (
                  <li key={r.key} className="lg-grid">
                    <span className="lg-span-4 lg-type-name"><i className="lg-square" style={{ background: `var(--viz-${Math.max(1, 5 - i)})` }} aria-hidden="true" />{r.name}</span>
                    <span className="lg-span-2 lg-row-end font-data">{r.label}</span>
                  </li>
                ))}
              </ul>
            </ChartFrame>
          </div>
        </section>
      ) : null}
    </div>
  );
}

// ---- My data ----

export type Records = "trips" | "passes" | "probes" | "notes";

export function MyDataPage({ data, onBack, onRecords, account }: { data: Loaded; onBack: () => void; onRecords: (r: Records) => void; account: AccountProps }) {
  const [exporting, setExporting] = useState<"idle" | "busy" | "failed">("idle");
  async function exportCsv() {
    setExporting("busy");
    try {
      const token = await accessToken();
      const res = await fetch("/api/log/export", { headers: { authorization: `Bearer ${token ?? ""}` } });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: "trolling-log.csv" });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setExporting("idle");
    } catch { setExporting("failed"); }
  }
  const min = data.min_personal_passes;
  const rows: { key: Records; icon: ReactNode; name: string; line: string; count: number }[] = [
    { key: "trips", icon: <Route aria-hidden="true" />, name: "Trips", line: "Every trip, newest first", count: data.trips.length },
    { key: "passes", icon: <Fish aria-hidden="true" />, name: "Passes", line: "Edit or remove a pass", count: data.passes.length },
    { key: "probes", icon: <Thermometer aria-hidden="true" className="lg-sonar" />, name: "Probe readings", line: "Breaks and temperatures", count: data.probes.length },
    { key: "notes", icon: <NotebookPen aria-hidden="true" />, name: "Notes", line: "Pinned ones show with your setups", count: data.notes.length },
  ];
  return (
    <>
      <PageHead title="My data" sub="Yours alone. No other angler sees it." onBack={onBack} />
      <div className="lg-grid">
        {[["Trips", data.trips.length], ["Passes", data.passes.length], ["Probes", data.probes.length]].map(([label, n]) => (
          <div key={label} className="lg-span-2 lg-tile lg-glass"><span className="wl-label">{label}</span><b className="font-data text-title-1">{n}</b></div>
        ))}
      </div>
      <section className="lg-card" aria-labelledby="own-results">
        <div className="lg-card-pad">
          <h3 id="own-results" className="text-ui">Your own results</h3>
          <p className="text-small text-ink-2">After {min} passes at a port, your setups learn from your own log.</p>
        </div>
        {data.progress.length ? (
          <div className="lg-grid lg-card-grid lg-rings">
            {data.progress.map((p) => {
              const r = ringState(p.passes, min);
              return (
                <div key={p.port} role="group" aria-label={`${p.port}: ${p.passes} of ${min} passes`} className="lg-span-2 lg-ring-cell">
                  <Ring fraction={r.fraction} size={64} stroke={5} tone={r.done ? "lume" : "ink"}><b className="font-data">{p.passes}</b><small>of {min}</small></Ring>
                  <span className="text-ui">{p.port}</span>
                  <span className={`text-small ${r.done ? "text-lume-text" : "text-ink-2"}`}>{r.line}</span>
                </div>
              );
            })}
          </div>
        ) : <p className="lg-card-pad text-ink-2">No passes logged yet.</p>}
        <p className="lg-card-pad lg-rule text-small text-ink-3">Counted the way your own results are chosen: passes at the port and its neighbours, within a month either side of today&apos;s date, in any year. A setup also looks only at passes in its own depth band, so its count can be lower. Your results re-order what the rules allow; they never bring back a lure or color a rule leaves out.</p>
      </section>
      <section aria-labelledby="records" className="flex flex-col gap-3">
        <Label id="records">Records</Label>
        <div className="lg-card">
          <ul className="lg-rows">
            {rows.map((r) => (
              <li key={r.key}>
                <button type="button" className="lg-row lg-grid lg-row-btn" onClick={() => onRecords(r.key)} aria-label={`${r.name}, ${r.count}`}>
                  <span className="lg-span-1 lg-row-icon">{r.icon}</span>
                  <span className="lg-span-4 min-w-0"><span className="lg-row-title">{r.name}</span><span className="lg-row-sub">{r.line}</span></span>
                  <span className="lg-span-1 lg-row-end"><b className="font-data">{r.count}</b><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="lg-card" aria-labelledby="export">
        <div className="lg-card-pad flex flex-col gap-3">
          <h3 id="export" className="text-ui">Export</h3>
          <p className="text-ink-2">Every trip, pass, probe reading and note in one CSV.</p>
          <Button className="w-full" disabled={exporting === "busy"} onClick={() => void exportCsv()}><Download aria-hidden="true" /> <span key={exporting === "busy" ? "busy" : "idle"} className="m-value">{exporting === "busy" ? "Preparing…" : "Download CSV"}</span></Button>
          {exporting === "failed" ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{typeof navigator !== "undefined" && !navigator.onLine ? "You're offline. Export when you have a signal." : "Couldn't export your log. Try again."}</p> : null}
        </div>
      </section>
      <section aria-labelledby="privacy" className="flex flex-col gap-3">
        <Label id="privacy">Privacy and sharing</Label>
        <div className="lg-card lg-switches">
          <ChoicesSwitch userId={account.userId} />
          <MyDataSharing />
          <RecapSetting bare />
          <Link href="/privacy" className="lg-row lg-grid lg-row-btn">
            <span className="lg-span-1 lg-row-icon"><Lock aria-hidden="true" /></span>
            <span className="lg-span-4 lg-row-title">Privacy page</span>
            <span className="lg-span-1 lg-row-end"><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" /></span>
          </Link>
        </div>
      </section>
      <DeletePanel
        email={account.email} userId={account.userId} exportCsv={() => void exportCsv()} exporting={exporting === "busy"}
        onLogDeleted={account.onLogDeleted} onAccountDeleted={account.onAccountDeleted}
      />
    </>
  );
}

/** The Sharing settings card in My data (docs/PORT-MAP-REPORTS.md, 5.3), with "What is shared" above the switch. */
function MyDataSharing() {
  const { read, setOn, deleteShared } = useSharing();
  if (read.state === "loading") return <p className="lg-card-pad text-small text-ink-2">Loading your sharing choice…</p>;
  if (read.state === "failed") return <p className="lg-card-pad text-ink-2">Your sharing choice loads when you have a signal.</p>;
  if (read.state !== "ready") return null;
  return <SharingCard sharing={read.sharing} setOn={setOn} deleteShared={deleteShared} explain />;
}

// ---- Records: passes, probe readings, notes ----

export function PassesPage({ data, catalog, apply, patch, onBack }: { data: Loaded; catalog: Catalog | null; apply: Apply; patch: Patch; onBack: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [shown, setShown] = useState(5);
  const undo = useUndoDelete(apply, patch);
  const groups = passesByTrip({ trips: data.trips, passes: data.passes.filter((p) => p.id !== undo.hiddenId) });
  const save = (p: DataPass, change: Parameters<typeof passEdit>[1]) => {
    const op = passEdit(p, change);
    apply((s) => queue(s, op));
    patch((d) => ({ ...d, passes: d.passes.map((x) => (x.id === p.id ? { ...x, lure_depth_ft: op.lure_depth_ft, speed_mph: op.speed_mph, outcome: op.outcome, hit_at: op.hit_at, species: op.species } : x)) }));
    setEditing(null);
  };
  return (
    <>
      <PageHead title="Passes" sub="Tap a pass to edit it." onBack={onBack} backLabel="My data" />
      {undo.bar}
      {groups.length ? groups.slice(0, shown).map(({ trip, passes }) => (
        <section key={trip.id} className="lg-card" aria-labelledby={`pt-${trip.id}`}>
          <div className="lg-card-pad lg-label lg-label-card"><h3 id={`pt-${trip.id}`}>{trip.port} · {shortDay(trip.started_at)}</h3><span>{plural(passes.length, "pass", "passes")}</span></div>
          <ul className="lg-rows">
            {passes.map((p) => (
              <li key={p.id} className={p.id === undo.removingId ? "m-row-remove" : undefined}>
                <button type="button" className="lg-row lg-grid lg-row-btn" aria-expanded={editing === p.id} onClick={() => setEditing(editing === p.id ? null : p.id)}>
                  <span className="lg-span-1"><Pic look={lookFor(catalog, p.lure_id, p.finish_id)} /></span>
                  <span className="lg-span-3 min-w-0">
                    <span className="lg-row-title">{p.line_name ?? "Line not named"}</span>
                    <span className="lg-row-sub">{p.lure_name ?? typeName(p.lure_type)} · {p.lure_depth_ft ?? "—"} ft · {clock(p.started_at)}</span>
                  </span>
                  <span className="lg-span-2 lg-row-end lg-outcome">
                    <span className={`lg-chip-out${p.outcome === "no_hit" ? " text-ink-3" : ""}`}>{p.outcome === "landed" ? <><Square species={p.species} />{speciesWord(p.species)}</> : OUTCOME_WORD[p.outcome]}</span>
                    <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className={editing === p.id ? "lg-chev-open" : undefined} />
                  </span>
                </button>
                <Disclosure open={editing === p.id}>
                  <PassEditor pass={p} onCancel={() => setEditing(null)} onSave={(change) => save(p, change)}
                    onDelete={() => { setEditing(null); undo.remove({ type: "pass_delete", id: p.id }, "Pass", (d) => ({ ...d, passes: d.passes.filter((x) => x.id !== p.id) })); }} />
                </Disclosure>
              </li>
            ))}
          </ul>
        </section>
      )) : <MutedPanel><p className="text-ink-2">No passes logged yet.</p></MutedPanel>}
      {groups.length > shown ? <Button onClick={() => setShown(shown + 5)}>Earlier trips</Button> : null}
    </>
  );
}

export function ProbesPage({ data, apply, patch, onBack }: { data: Loaded; apply: Apply; patch: Patch; onBack: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const undo = useUndoDelete(apply, patch);
  const probes = data.probes.filter((r) => r.id !== undo.hiddenId);
  return (
    <>
      <PageHead title="Probe readings" sub={plural(probes.length, "reading")} onBack={onBack} backLabel="My data" />
      {undo.bar}
      <section className="lg-card" aria-label="Probe readings">
        {probes.length ? (
          <ul className="lg-rows">
            {probes.map((r) => (
              <li key={r.id} className={r.id === undo.removingId ? "m-row-remove" : undefined}>
                <button type="button" className="lg-row lg-grid lg-row-btn" aria-expanded={editing === r.id} onClick={() => setEditing(editing === r.id ? null : r.id)}>
                  <span className="lg-span-1 lg-row-icon"><Thermometer aria-hidden="true" className="lg-sonar" /></span>
                  <span className="lg-span-4 min-w-0">
                    <span className="lg-row-title">{dayTime(r.taken_at)}</span>
                    <span className="lg-row-sub">{[r.port, r.break_depth_ft !== null ? `Break ${r.break_depth_ft} ft` : null, r.profile?.length ? `${r.profile.length} ${r.profile.length === 1 ? "temperature" : "temperatures"}` : null, r.speed_at_ball_mph !== null ? `${r.speed_at_ball_mph.toFixed(1)} mph at the ball` : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="lg-span-1 lg-row-end"><ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className={editing === r.id ? "lg-chev-open" : undefined} /></span>
                </button>
                <Disclosure open={editing === r.id}>
                  <ProbeEditor probe={r} onCancel={() => setEditing(null)}
                    onSave={(change) => { const op = probeEdit(r, change); apply((s) => queue(s, op)); patch((d) => ({ ...d, probes: d.probes.map((x) => (x.id === r.id ? { ...x, break_depth_ft: op.break_depth_ft, speed_at_ball_mph: op.speed_at_ball_mph } : x)) })); setEditing(null); }}
                    onDelete={() => { setEditing(null); undo.remove({ type: "probe_delete", id: r.id }, "Reading", (d) => ({ ...d, probes: d.probes.filter((x) => x.id !== r.id) })); }} />
                </Disclosure>
              </li>
            ))}
          </ul>
        ) : <p className="lg-card-pad text-ink-2">No probe readings yet.</p>}
      </section>
    </>
  );
}

const NOTE_ICON = { port: Anchor, pattern: Waves, trip: Route, lure: Fish } as const;

export function NotesPage({ data, catalog, apply, patch, onBack, onAdd }: { data: Loaded; catalog: Catalog | null; apply: Apply; patch: Patch; onBack: () => void; onAdd: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const undo = useUndoDelete(apply, patch);
  const notes = data.notes.filter((n) => n.id !== undo.hiddenId);
  const { pinned, recent } = notesOrder(notes);
  const row = (n: DataNote) => {
    const Icon = NOTE_ICON[n.subject_type];
    const look = n.subject_type === "lure" ? lookFor(catalog, n.subject_id, null) : null;
    return (
      <li key={n.id} className={n.id === undo.removingId ? "m-row-remove" : undefined}>
        <button type="button" className="lg-row lg-grid lg-row-btn lg-note" aria-expanded={editing === n.id} onClick={() => setEditing(editing === n.id ? null : n.id)}>
          <span className={`lg-span-1 lg-note-icon${n.pinned ? " lg-pinned-ring" : ""}`}>{look ? <Pic look={look} /> : <span className="lg-icon-tile"><Icon size={18} strokeWidth={2.5} aria-hidden="true" /></span>}</span>
          <span className="lg-span-3 min-w-0"><span className="lg-row-title">{n.subject ?? "A note"}</span><span className="lg-row-sub text-ink-3">{noteWhere(n, data.trips)}</span></span>
          <span className="lg-span-2 lg-row-end">{n.pinned ? <span className="lg-pin-tag"><Pin size={14} strokeWidth={2.5} aria-hidden="true" />Pinned</span> : null}<ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" className={editing === n.id ? "lg-chev-open" : undefined} /></span>
          <span className="lg-note-body">{n.body}</span>
        </button>
        <Disclosure open={editing === n.id}>
          <NoteEditor note={n} onCancel={() => setEditing(null)}
            onSave={(change) => { const op = noteEdit(n, change); apply((s) => queue(s, op)); patch((d) => ({ ...d, notes: d.notes.map((x) => (x.id === n.id ? { ...x, body: op.body, pinned: op.pinned } : x)) })); setEditing(null); }}
            onDelete={() => { setEditing(null); undo.remove({ type: "note_delete", id: n.id }, "Note", (d) => ({ ...d, notes: d.notes.filter((x) => x.id !== n.id) })); }} />
        </Disclosure>
      </li>
    );
  };
  return (
    <>
      <PageHead title="Notes" sub={`${plural(notes.length, "note")}. Pinned ones show with your setups.`} onBack={onBack} backLabel="My data" />
      {/* One lume button on the screen: while a note is open, its Save changes is the one. */}
      {editing ? null : <Button variant="primary" onClick={onAdd}>Add a note</Button>}
      {undo.bar}
      {!notes.length ? <p className="text-ink-2">No notes yet.</p> : null}
      {pinned.length ? <section aria-labelledby="pinned" className="flex flex-col gap-3"><Label id="pinned" count={pinned.length}>Pinned</Label><div className="lg-card"><ul className="lg-rows">{pinned.map(row)}</ul></div></section> : null}
      {recent.length ? <section aria-labelledby="recent" className="flex flex-col gap-3"><Label id="recent" count={recent.length}>Recent</Label><div className="lg-card"><ul className="lg-rows">{recent.map(row)}</ul></div></section> : null}
    </>
  );
}
