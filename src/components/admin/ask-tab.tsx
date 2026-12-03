"use client";
/**
 * The admin Ask tab (docs/ASK-TERN.md, 7): questions per day, the share answered by the fast path, check failures,
 * thumbs-down answers with their lookups, and the most common questions that found no data. The last list is how
 * the owner sees what to build or which ports lack data. Loaded when the tab opens.
 */
import { useEffect, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import type { AskOverview } from "@/server/ask/admin";
import { call, day } from "./call";

const ROUTE_WORD: Record<string, string> = {
  ok: "Used the model's plan", empty: "The model planned no lookups", refused: "The model gave no plan (refused or cut off)",
  all_dropped: "Every call the model planned failed a lookup's schema", error: "The routing call failed", timeout: "The routing call ran out of time",
};

export function AskTab() {
  const [data, setData] = useState<AskOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    call("/api/admin/ask").then(async (r) => { if (!r.ok) throw new Error(String(r.status)); const d = (await r.json()) as AskOverview; if (live) setData(d); })
      .catch(() => { if (live) setError("Couldn't load. Check your connection and try again."); });
    return () => { live = false; };
  }, []);
  if (error) return <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p></div>;
  if (!data) return <LoadingLines label="Loading questions" />;
  if (!data.days.length) return <div className="adm-empty"><h2>No questions yet</h2><p>This shows what anglers ask Waypoint over the last 30 days. Nobody has asked yet.</p></div>;
  const total = data.days.reduce((s, d) => s + d.questions, 0);
  return (
    <div className="adm-ask" data-admin-ask>
      <div className="adm-group">Last 30 days: {total} questions, {data.fast_share === null ? "none" : `${Math.round(data.fast_share * 100)}%`} answered by the fast path (a port or lure on its own, no model).</div>
      <ul className="adm-list" aria-label="Questions per day">
        {data.days.map((d) => (
          <li key={d.day} className="mr-listrow">
            <span className="mr-id">{d.day}</span>
            <span className="mr-title">{d.questions} questions</span>
            <span className="mr-meta"><span className="mr-badge">{d.fast} fast path</span><span className="mr-badge">{d.template} template</span><span className="mr-badge">{d.down} thumbs down</span></span>
          </li>
        ))}
      </ul>

      <div className="adm-group">Most common questions with no data: what to build, or which ports lack data.</div>
      {data.no_data.length ? (
        <ul className="adm-list" aria-label="Questions with no data">
          {data.no_data.map((x) => (
            <li key={`${x.question}/${x.port}`} className="mr-listrow">
              <span className="mr-id">{x.times}×</span>
              <span className="mr-title">{x.question}<span className="adm-audit-observed">{x.missing.join(" ")}</span></span>
              <span className="mr-meta">{x.port ? <span className="mr-badge">{x.port}</span> : null}</span>
            </li>
          ))}
        </ul>
      ) : <p className="adm-note">None.</p>}

      <div className="adm-group">Thumbs down, with the lookups behind each answer.</div>
      {data.thumbs_down.length ? (
        <ul className="adm-list" aria-label="Thumbs down">
          {data.thumbs_down.map((x) => (
            <li key={x.id} className="mr-listrow">
              <span className="mr-id">{day(x.created_at)}</span>
              <span className="mr-title">{x.question}<span className="adm-audit-observed">{x.answer}</span></span>
              <span className="mr-meta">{x.lookups.map((l) => <span key={l} className="mr-badge">{l}</span>)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="adm-note">None.</p>}

      <div className="adm-group">The model&apos;s plans: used as given (ok), or why the keyword router stood in.</div>
      {data.routes.length ? (
        <ul className="adm-list" aria-label="Routing">
          {data.routes.map((r) => (
            <li key={r.status} className="mr-listrow">
              <span className="mr-id">{r.times}×</span>
              <span className="mr-title">{ROUTE_WORD[r.status] ?? r.status}{r.example ? <span className="adm-audit-observed">{r.example}</span> : null}</span>
            </li>
          ))}
        </ul>
      ) : <p className="adm-note">No model plans yet.</p>}

      <div className="adm-group">Check failures: answers the model wrote that the check turned down. The angler saw a retry or the template.</div>
      {data.failures.length ? (
        <ul className="adm-list" aria-label="Check failures">
          {data.failures.map((x) => (
            <li key={x.id} className="mr-listrow">
              <span className="mr-id">{day(x.created_at)}</span>
              <span className="mr-title">{x.question}<span className="adm-audit-observed">{x.problems.join("; ")}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="adm-note">None.</p>}
    </div>
  );
}
