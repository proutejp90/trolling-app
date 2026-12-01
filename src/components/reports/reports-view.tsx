"use client";
/**
 * The reports screen (docs/PORT-MAP-REPORTS.md, 4; the owner's board "Reports screen"). The digest on top, then
 * every report from the last 21 days, grouped by week: its source and date, the port, the text as the DNR wrote
 * it, a depth bar, the species and the lures. Anglers on this app are one grouped row, never by name.
 */
import { LoadingLines, Stagger } from "@/components/ui/motion";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Chip } from "@/components/ui/chip";
import { DigestCard, useShowSummaries } from "@/components/quiz/summaries";
import { TargetsLine } from "@/components/quiz/target-picker";
import { fishColor } from "@/lib/fish";
import { todayAt } from "@/lib/home";
import { accessToken } from "@/lib/supabase";
import { defaultTarget } from "@/lib/target";
import type { PortInfo } from "@/server/ports";
import type { ReportsScreen, ScreenReport } from "@/server/reports/screen-data";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const span = (a: string, b: string) => (a === b ? day(a) : a.slice(5, 7) === b.slice(5, 7) ? `${day(a)}–${Number(b.slice(8, 10))}` : `${day(a)}–${day(b)}`);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
const SPECIES: Record<string, string> = { chinook: "Chinook", coho: "Coho", steelhead: "Steelhead", lake_trout: "Lake trout", brown_trout: "Brown trout", trout: "Trout", salmon: "Salmon", atlantic_salmon: "Atlantic salmon", pink_salmon: "Pink salmon" };
const LURES: Record<string, string> = { spoon: "Spoon", plug: "Plug", flasher_fly: "Flasher and fly", meat_rig: "Meat rig" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SCALE = 150;

/** A 12px bar from the surface to 150 ft with the range drawn, and the range as a number. */
function DepthBar({ depth }: { depth: { min: number; max: number } }) {
  const pct = (ft: number) => (Math.min(ft, SCALE) / SCALE) * 100;
  return (
    <span className="reports-depth">
      <span className="ai-depth" role="img" aria-label={`${depth.min} to ${depth.max} feet down, on a scale from the surface to ${SCALE} feet`}>
        <span className="ai-depth-fill" style={{ left: `${pct(depth.min)}%`, width: `${Math.max(1.5, pct(depth.max) - pct(depth.min))}%` }} />
      </span>
      <span className="font-data text-small text-ink">{depth.min === depth.max ? depth.min : `${depth.min}–${depth.max}`} ft</span>
    </span>
  );
}

function Fish({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul className="home-targets" aria-label="Species">
      {list.map((s) => <li key={s}><span className="fish-square" aria-hidden="true" style={{ "--fish": fishColor(s) ?? "var(--ink-2)" } as CSSProperties} />{SPECIES[s] ?? cap(s.replace(/_/g, " "))}</li>)}
    </ul>
  );
}

function ReportRow({ r }: { r: ScreenReport }) {
  return (
    <li className="reports-row" data-report-row>
      <div className="reports-row-head"><span className="font-semibold text-ink">Michigan DNR</span><span className="text-small text-ink-2">{day(r.report_date)}</span></div>
      <span className="text-small text-ink-2">{r.port}{r.nearby ? " · nearby" : ""}</span>
      {/* The DNR's own words, shown as plain text. Nothing in them is acted on. */}
      <p className="text-ink" data-report-text={r.text ? "dnr" : "app"}>{r.text ?? r.line}</p>
      {r.depth_ft ? <DepthBar depth={r.depth_ft} /> : null}
      <Fish list={r.species} />
      {r.lures.length ? <ul className="flex flex-wrap gap-2" aria-label="Lures named">{r.lures.map((l) => <li key={l} className="wl-chip wl-glass-control">{cap(l)}</li>)}</ul> : null}
      <span className="self-start"><Chip>DNR weekly</Chip></span>
    </li>
  );
}

export function ReportsView({ port }: { port: PortInfo }) {
  const date = useMemo(() => todayAt(port.time_zone), [port.time_zone]);
  const [nearby, setNearby] = useState(false);
  const [data, setData] = useState<ReportsScreen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAi] = useShowSummaries();
  useEffect(() => {
    const q = new URLSearchParams({ port: port.name, date, target: defaultTarget(date), ...(nearby ? { nearby: "1" } : {}) });
    accessToken().catch(() => null)
      .then((token) => fetch(`/api/reports?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }))
      .then(async (res) => { const body = await res.json(); if (!res.ok) throw new Error(body.error ?? "Reports couldn't load. Try again."); setData(body); setError(null); })
      .catch((err: Error) => setError(err.message));
  }, [port.name, date, nearby]);
  const toList = () => document.getElementById("all-reports")?.scrollIntoView({ block: "start", behavior: globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  // Grouped by week, counted back from today at the port.
  const groups = useMemo(() => {
    const out: { title: string; rows: ScreenReport[] }[] = [];
    for (const r of data?.reports ?? []) {
      const ago = daysBetween(date, r.report_date), title = ago < 7 ? "This week" : ago < 14 ? "Last week" : "Earlier";
      const g = out.find((x) => x.title === title);
      if (g) g.rows.push(r); else out.push({ title, rows: [r] });
    }
    return out;
  }, [data, date]);
  const count = (data?.reports.length ?? 0) + (data?.app ? 1 : 0);

  return (
    <div className="home-top reports-page">
      <Link href={`/port/${port.slug}`} className="port-back"><ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />{port.name}</Link>
      <header>
        <p className="wl-label">Reports · last 21 days</p>
        <h1 className="text-title-1" tabIndex={-1} data-screen-heading>{port.name}</h1>
      </header>
      <div role="tablist" aria-label="Which ports" className="reports-switch">
        <button type="button" role="tab" aria-selected={!nearby} className="lake-tab m-select" onClick={() => setNearby(false)}>This port</button>
        <button type="button" role="tab" aria-selected={nearby} className="lake-tab m-select" onClick={() => setNearby(true)}>With nearby</button>
      </div>
      {error ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{error}</p> : null}
      {!data && !error ? <LoadingLines label="Loading reports…" lines={5} /> : null}
      {data ? (
        <div key={nearby ? "nearby" : "port"} role="tabpanel" aria-label={nearby ? "With nearby" : "This port"} data-dir={nearby ? undefined : "back"} className="flex min-w-0 flex-col gap-3">
          <TargetsLine targets={data.targets} />
          <p className="text-small text-ink-2">{nearby ? "This port and its neighbors." : "This port only."} {data.species_note}</p>
          {data.paused ? <p role="status" className="rounded-md bg-sonar-soft p-3 text-sonar">{data.paused}</p> : null}
          {showAi ? <DigestCard digest={data.digest} loading={false} onReports={count ? toList : undefined} reportsLabel="Jump to the list" /> : null}
          <section aria-labelledby="all-reports" className="wl-panel wl-glass-panel" data-all-reports>
            <div className="dash-head"><h2 id="all-reports" className="wl-panel-title scroll-mt-4">All reports</h2><Chip>{String(count)}</Chip></div>
            {count ? (
              <>
                {data.app ? (
                  <ul className="reports-list" aria-label="Anglers on this app">
                    <li className="reports-row" data-app-row>
                      <div className="reports-row-head"><span className="font-semibold text-ink">Anglers on this app</span><span className="text-small text-ink-2">{span(data.app.first, data.app.last)}</span></div>
                      <span className="text-small text-ink-2">{data.port}</span>
                      <p className="text-ink">{data.app.line}</p>
                      {data.app.depth_ft ? <DepthBar depth={data.app.depth_ft} /> : null}
                      <Fish list={data.app.species} />
                      {data.app.lure_types.length ? <ul className="flex flex-wrap gap-2" aria-label="Lures named">{data.app.lure_types.map((l) => <li key={l} className="wl-chip wl-glass-control">{LURES[l] ?? l}</li>)}</ul> : null}
                      <span className="self-start"><Chip>Grouped · no names</Chip></span>
                    </li>
                  </ul>
                ) : null}
                {groups.map((g) => (
                  <div key={g.title}>
                    <h3 className="wl-label reports-week">{g.title}</h3>
                    <Stagger as="ul" className="reports-list" aria-label={g.title}>{g.rows.map((r) => <ReportRow key={`${r.port}-${r.report_date}`} r={r} />)}</Stagger>
                  </div>
                ))}
              </>
            ) : (
              <p className="p-4 text-ink-2">No reports for {nearby ? "this port or its neighbors" : "this port"} in the last 21 days.{!nearby && data.nearby_count ? ` ${data.nearby_count} from nearby ports under With nearby.` : ""}</p>
            )}
            <div className="ai-foot"><span className="text-small text-ink-2">Report text is shown as the DNR wrote it.</span></div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
