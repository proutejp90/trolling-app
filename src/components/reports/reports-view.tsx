"use client";
/**
 * The reports screen (docs/REPORTS-SCREEN.md; the owner's board "Reports · digest above the list"). The digest on
 * top, then every report from the last 21 days for this port and its neighbors, newest first, each in the app's
 * own words. Anglers on this app appear as one grouped row, never by name. Every line is written on the server.
 */
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Chip } from "@/components/ui/chip";
import { DigestCard, useShowSummaries } from "@/components/quiz/summaries";
import { accessToken } from "@/lib/supabase";
import type { ReportsScreen } from "@/server/reports/screen-data";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const span = (a: string, b: string) => (a === b ? day(a) : a.slice(5, 7) === b.slice(5, 7) ? `${day(a)}–${Number(b.slice(8, 10))}` : `${day(a)}–${day(b)}`);

export function ReportsView() {
  const params = useSearchParams();
  const port = params.get("port") ?? "", date = params.get("date") ?? "", target = params.get("target");
  const [data, setData] = useState<ReportsScreen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAi] = useShowSummaries();
  useEffect(() => {
    if (!port || !date) { setError("Pick a port from Home to see its reports."); return; }
    const q = new URLSearchParams({ port, date, ...(target ? { target } : {}) });
    accessToken().catch(() => null)
      .then((token) => fetch(`/api/reports?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }))
      .then(async (res) => { const body = await res.json(); if (!res.ok) throw new Error(body.error ?? "Reports couldn't load. Try again."); setData(body); })
      .catch((err: Error) => setError(err.message));
  }, [port, date, target]);
  const toList = () => document.getElementById("all-reports")?.scrollIntoView({ block: "start", behavior: globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  if (error) return <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{error}</p>;
  if (!data) return <p role="status" className="text-ink-2">Loading reports…</p>;
  const count = data.reports.length + (data.app ? 1 : 0);
  return (
    <div className="home-top reports-page">
      <header className="flex flex-col gap-1">
        <h1 className="text-title-1" tabIndex={-1} data-screen-heading>Reports for {data.port}</h1>
        <p className="text-ink-2">Last 21 days, this port and its neighbors. {data.species_note}</p>
      </header>
      {data.paused ? <p role="status" className="rounded-md bg-sonar-soft p-3 text-sonar">{data.paused}</p> : null}
      {showAi ? <DigestCard digest={data.digest} loading={false} onReports={count ? toList : undefined} reportsLabel="Jump to the list" /> : null}
      <section aria-labelledby="all-reports" className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h2 id="all-reports" className="wl-label scroll-mt-4">All reports</h2>
          <Chip>{String(count)}</Chip>
        </div>
        {count ? (
          <ul className="wl-panel wl-glass-panel reports-list" aria-label="Reports, newest first">
            {data.app ? (
              <li className="reports-row" data-app-row>
                <div className="reports-row-head"><span className="font-semibold text-ink">Anglers on this app</span><span className="text-small text-ink-2">{span(data.app.first, data.app.last)}</span></div>
                <p className="text-ink">{data.app.line}</p>
                <span className="self-start"><Chip>Grouped · no names</Chip></span>
              </li>
            ) : null}
            {data.reports.map((r) => (
              <li key={`${r.port}-${r.report_date}`} className="reports-row" data-report-row>
                <div className="reports-row-head"><span className="font-semibold text-ink">Michigan DNR · {r.port}</span><span className="text-small text-ink-2">{day(r.report_date)}</span></div>
                <p className="text-ink">{r.line}</p>
                <span className="self-start"><Chip>{r.nearby ? `Nearby port · ${Math.round(r.distance_mi)} mi` : "DNR weekly"}</Chip></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="wl-panel wl-glass-panel p-4 text-ink-2">No reports for this port in the last 21 days. Reports from the DNR and anglers on this app will show here.</p>
        )}
      </section>
    </div>
  );
}
