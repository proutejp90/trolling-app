"use client";

import { ArrowLeft, Plus, Ruler } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Stepper } from "@/components/ui/stepper";
import { depthLine, LINE_TYPES, LINE_TYPE_NAME, lineWords, methodWords, type DepthInput, type LineType, type MyDepth } from "@/lib/dive-depth";

/**
 * My depths (docs/LAKES-WALLEYE-SPEC.md, section 7): the angler's own dive depths, typed in or measured by ticking
 * bottom. They are kept on the account, so the list needs a sign-in. A device's name is the angler's own words and is
 * only ever shown as text.
 */
export interface DepthLure { id: string; name: string; lure_type: string }
export interface MyDepths {
  /** Null until the account's list has been read. */
  depths: MyDepth[] | null; lures: DepthLure[]; failed: boolean;
  add: (d: DepthInput) => Promise<string | null>;
  remove: (id: string) => Promise<boolean>;
}

async function token(): Promise<string | null> {
  try { const { accessToken } = await import("@/lib/supabase"); return await accessToken(); } catch { return null; }
}

/** The signed-in angler's depths. Nothing is asked for until `on`: a visitor with no walleye side never loads them. */
export function useMyDepths(on: boolean): MyDepths {
  const [depths, setDepths] = useState<MyDepth[] | null>(null);
  const [lures, setLures] = useState<DepthLure[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    (async () => {
      const t = await token();
      if (!t) return;
      try {
        const res = await fetch("/api/account/depths", { headers: { authorization: `Bearer ${t}` } });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { depths: MyDepth[]; lures: DepthLure[] };
        if (live) { setDepths(body.depths); setLures(body.lures); setFailed(false); }
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [on]);
  const add = useCallback(async (d: DepthInput) => {
    const t = await token();
    if (!t) return "Sign in to keep your depths.";
    try {
      const res = await fetch("/api/account/depths", { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(d) });
      const body = (await res.json().catch(() => null)) as { depths?: MyDepth[]; error?: string } | null;
      if (!res.ok || !body?.depths) return body?.error ?? "Couldn't save that depth. Try again.";
      setDepths(body.depths);
      return null;
    } catch { return "Couldn't save that depth. Try again when you have a signal."; }
  }, []);
  const remove = useCallback(async (id: string) => {
    const t = await token();
    if (!t) return false;
    try {
      const res = await fetch(`/api/account/depths?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${t}` } });
      if (!res.ok) return false;
      setDepths(((await res.json()) as { depths: MyDepth[] }).depths);
      return true;
    } catch { return false; }
  }, []);
  return { depths, lures, failed, add, remove };
}

export function MyDepthsCard({ mine, signedIn, onAdd }: { mine: MyDepths; signedIn: boolean; onAdd: () => void }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const rows = mine.depths ?? [];
  return (
    <section className="lg-card mb-card" aria-labelledby="my-depths" data-my-depths>
      <div className="mb-depth-head">
        <span className="mb-icon text-ink-2"><Ruler size={20} strokeWidth={2.25} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="my-depths" className="text-title-3">My depths</h2>
          <p className="text-small text-ink-2">How deep your lures run, measured by you. Used ahead of anyone else&apos;s figure.</p>
        </div>
      </div>
      {!signedIn ? <p className="text-small text-ink-2" data-depths-sign-in>Sign in to keep your depths.</p>
        : mine.failed ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">Couldn&apos;t load your depths. Try again when you have a signal.</p>
        : mine.depths === null ? <p className="text-small text-ink-2" role="status">Loading your depths…</p>
        : rows.length === 0 ? <p className="text-small text-ink-2" data-depths-empty>None yet. Add one you have measured, or tick bottom once on a trip and it is kept here.</p>
        : (
          <ul className="mb-depths" aria-label="My depths">
            {rows.map((r) => (
              <li key={r.id} className="mb-depth" data-depth-row>
                <div className="min-w-0">
                  <span className="block truncate text-body font-semibold text-ink" data-depth-what>{[r.lure_name, r.device_id].filter(Boolean).join(", ") || "A lure"}</span>
                  <span className="block text-small text-ink" data-depth-line>{depthLine(r)}</span>
                  <span className="block text-small text-ink-2" data-depth-how>{[lineWords(r), methodWords(r.method)].filter(Boolean).join(" · ")}</span>
                </div>
                {removing === r.id ? (
                  <div className="mb-depth-confirm" role="group" aria-label="Remove this depth">
                    <button type="button" className="wl-btn wl-glass-control text-alert" onClick={async () => { setRemoving(null); if (!(await mine.remove(r.id))) setTold("Couldn't remove that depth. Try again."); }}>Remove</button>
                    <button type="button" className="wl-btn wl-glass-control" onClick={() => setRemoving(null)}>Keep</button>
                  </div>
                ) : <button type="button" className="wl-btn wl-btn-ghost text-alert" aria-label={`Remove: ${depthLine(r)}`} onClick={() => { setTold(null); setRemoving(r.id); }}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
      {told ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{told}</p> : null}
      {signedIn && mine.depths !== null ? <button type="button" className="wl-btn wl-glass-control mb-add" onClick={onAdd}><Plus size={18} strokeWidth={2.5} aria-hidden="true" />Add a depth</button> : null}
    </section>
  );
}

const NO_LURE = "";
/** Add a depth by hand: the lure or what takes it down, the line, feet out, speed and the depth it ran. */
export function AddDepth({ mine, onBack }: { mine: MyDepths; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo({ top: 0 }); heading.current?.focus({ preventScroll: true }); }, []);
  const [lure, setLure] = useState<string>(mine.lures[0]?.id ?? NO_LURE);
  const [device, setDevice] = useState("");
  const [lineType, setLineType] = useState<LineType | "">("");
  const [test, setTest] = useState<number | null>(null);
  const [feet, setFeet] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [depth, setDepth] = useState<number | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const what = device.trim();
    if (lure === NO_LURE && !what) return setTold("Pick the lure, or say what took it down.");
    if (feet === null || depth === null) return setTold("Set the feet out and the depth.");
    setSaving(true); setTold(null);
    const problem = await mine.add({ lure_model_id: lure === NO_LURE ? null : lure, device_id: what || null, line_type: lineType || null, line_test_lb: lineType ? test : null, feet_out: feet, speed_mph: speed, depth_ft: depth });
    setSaving(false);
    if (problem) setTold(problem); else onBack();
  };
  return (
    <div className="boat-page lg-page mb-page" data-add-depth>
      <div className="lg-grid mb-sub-head">
        <div className="lg-span-5 min-w-0"><h1 ref={heading} className="text-title-1 outline-none" tabIndex={-1} data-screen-heading>Add a depth</h1><p className="text-small text-ink-2">One you measured yourself.</p></div>
        <button type="button" className="wl-btn wl-glass-control lg-span-1 mb-back" aria-label="Back to My boat" onClick={onBack}><ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" /></button>
      </div>
      <section className="lg-card mb-card" aria-label="The depth">
        <label className="flex flex-col gap-1">
          <span className="wl-label">Lure</span>
          <select className="boat-select wl-glass-control" value={lure} onChange={(e) => setLure(e.target.value)} aria-label="Lure">
            {mine.lures.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value={NO_LURE}>No lure: a device on its own</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="wl-label">What took it down, if anything</span>
          <input className="boat-select wl-glass-control" maxLength={60} value={device} onChange={(e) => setDevice(e.target.value)} placeholder="2 oz snap weight" aria-label="What took it down" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="wl-label">Line</span>
          <select className="boat-select wl-glass-control" value={lineType} onChange={(e) => setLineType(e.target.value as LineType | "")} aria-label="Line">
            <option value="">Not given</option>
            {LINE_TYPES.map((t) => <option key={t} value={t}>{LINE_TYPE_NAME[t]}</option>)}
          </select>
        </label>
        {lineType ? <Stepper label="Line test" value={test} onChange={setTest} step={1} min={1} max={100} unit="lb" start={10} /> : null}
        <Stepper label="Feet out" value={feet} onChange={setFeet} step={5} min={5} max={1000} unit="ft" start={80} />
        <Stepper label="Speed" value={speed} onChange={setSpeed} step={0.1} min={0.5} max={5} unit="mph" digits={1} start={2} empty="Not given" />
        <Stepper label="Depth it ran" value={depth} onChange={setDepth} step={1} min={1} max={200} unit="ft" start={15} />
      </section>
      {told ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{told}</p> : null}
      <button type="button" className="wl-btn wl-btn-primary" disabled={saving} onClick={save}>Save depth</button>
    </div>
  );
}
