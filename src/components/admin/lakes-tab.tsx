"use client";
/**
 * The admin Lakes tab (docs/LAKES-WALLEYE-SPEC.md, 1): each lake's switch. Off, nobody sees it and nothing is fetched
 * for it. Testing, only admin accounts see it. On, everyone does. Turning a lake on for everyone asks once more.
 */
import { useCallback, useEffect, useState } from "react";
import { LoadingLines } from "@/components/ui/motion";
import type { AdminLake, LakeState } from "@/server/lakes";
import { call } from "./call";

const WORD: Record<LakeState, string> = { off: "Off", testing: "Testing: admins only", on: "On for everyone" };
const BUTTON: Record<LakeState, string> = { off: "Off", testing: "Testing", on: "On" };
const DONE: Record<LakeState, string> = { off: "is off", testing: "is in testing: admins only", on: "is on for everyone" };
const STATES: LakeState[] = ["off", "testing", "on"];

export function LakesTab() {
  const [lakes, setLakes] = useState<AdminLake[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const load = useCallback(() => {
    call("/api/admin/lakes").then(async (r) => { if (!r.ok) throw new Error(String(r.status)); setLakes(((await r.json()) as { lakes: AdminLake[] }).lakes); })
      .catch(() => setError("Couldn't load. Check your connection and try again."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = async (lake: AdminLake, state: LakeState) => {
    setAsking(null); setNote(null);
    const r = await call("/api/admin/lakes", { method: "POST", body: JSON.stringify({ id: lake.id, state }) }).catch(() => null);
    if (!r) { setProblems(["Couldn't save. Check your connection and try again."]); return; }
    const out = (await r.json().catch(() => ({}))) as { problems?: string[] };
    if (!r.ok) { setProblems(out.problems ?? ["Couldn't save. Try again."]); return; }
    setProblems([]); setNote(`${lake.name} ${DONE[state]}.`); load();
  };

  if (error) return <div className="adm-empty" role="alert"><h2>Couldn&apos;t load</h2><p>{error}</p></div>;
  if (!lakes) return <LoadingLines label="Loading lakes" />;
  return (
    <div className="adm-lakes" data-admin-lakes>
      <p className="adm-note">Off: nobody sees the lake and nothing is fetched for it. Testing: only admin accounts see it. On: everyone does. The data jobs pick up a change at their next run, within half an hour.</p>
      {note ? <p className="adm-note" role="status">{note}</p> : null}
      {problems.length ? <ul role="alert" className="adm-note">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      <ul className="adm-list">
        {lakes.map((l) => (
          <li key={l.id} className="mr-listrow" data-lake-row={l.id}>
            <span className="mr-title">{l.name}</span>
            <span className="mr-meta">
              <span className="mr-badge">{l.ports} {l.ports === 1 ? "port" : "ports"}</span>
              <span className="mr-badge" data-lake-state>{WORD[l.state]}</span>
              {asking === l.id ? (
                <span role="group" aria-label={`Turn ${l.name} on for everyone?`} style={{ display: "inline-flex", gap: "var(--space-2)", alignItems: "center" }}>
                  <span>Every angler will see {l.name}.</span>
                  <button type="button" className="mr-btn mr-btn-primary mr-btn-sm" onClick={() => set(l, "on")}>Turn on</button>
                  <button type="button" className="mr-btn mr-btn-ghost mr-btn-sm" onClick={() => setAsking(null)}>Cancel</button>
                </span>
              ) : STATES.map((s) => (
                <button key={s} type="button" className="mr-btn mr-btn-secondary mr-btn-sm" aria-label={`${l.name}: ${BUTTON[s]}`} aria-pressed={l.state === s} disabled={l.state === s}
                  onClick={() => { setProblems([]); if (s === "on") setAsking(l.id); else void set(l, s); }}>{BUTTON[s]}</button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
