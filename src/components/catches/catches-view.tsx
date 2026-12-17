"use client";
/**
 * Catch reports (docs/PORT-MAP-REPORTS.md, 5; the owner's boards "Catch reports · you share", "· not sharing yet",
 * "· turning on sharing" and "· fewer than 5 anglers"). Totals only, never a single catch or trip. Patterns and
 * speeds are for anglers who share: the server sends them to no one else, so the locked rows hold no names.
 */
import { ArrowLeft, Info, Lock } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Bars } from "@/components/charts/bars";
import { ChartFrame } from "@/components/charts/frame";
import { vizColor } from "@/components/charts/hatch";
import { Disclosure, LoadingLines } from "@/components/ui/motion";
import { fishColor } from "@/lib/fish";
import { accessToken } from "@/lib/supabase";
import { swatchParts } from "@/lib/swatch";
import type { PortInfo } from "@/server/ports";
import type { CatchReport } from "@/server/catches";
import { CharterSeason } from "./charter-season";
import { DnrOffSeason, DnrRecent, DnrSeasonChart } from "./dnr-season";
import { ShareExplainer, SharingCard, useSharing } from "./sharing";

type Data = CatchReport & { signed_in: boolean };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const SPECIES: Record<string, string> = { chinook: "Chinook", coho: "Coho", steelhead: "Steelhead", lake_trout: "Lake trout", brown_trout: "Brown trout", atlantic_salmon: "Atlantic salmon", pink_salmon: "Pink salmon" };
const LURES: Record<string, string> = { spoon: "Spoon", plug: "Plug", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", fly: "Fly", attractor: "Attractor" };
const name = (map: Record<string, string>, k: string) => map[k] ?? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");
const ofTotal = (n: number, total: number) => `${n} of ${total}`;
export const CAVEAT = "These count catches only. A lure that more anglers run will catch more fish partly for that reason. Nobody is named, and no single trip is shown.";
const SOURCE = "Anglers on this app who share · last 7 days";

/** One row of a ranked or banded list: the words, a bar in one hue, and "n of total". */
function Row({ label, lead, n, max, total, fade = false }: { label: string; lead?: React.ReactNode; n: number; max: number; total: number; fade?: boolean }) {
  const share = max ? n / max : 0;
  return (
    <li className="catch-row">
      <span className="catch-row-name">{lead}{label}</span>
      <span className="catch-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, share * 100)}%`, background: vizColor(4), opacity: fade ? 0.35 + 0.65 * share : 1 }} /></span>
      <span className="catch-row-n font-data">{ofTotal(n, total)}</span>
    </li>
  );
}

function Locked({ title }: { title: string }) {
  return (
    <div className="catch-locked" data-locked={title}>
      <Lock size={16} strokeWidth={2.5} aria-hidden="true" />
      <span className="font-semibold text-ink">{title}</span>
      <span className="text-small text-ink-2">For anglers who share</span>
    </div>
  );
}

function Invitation({ onWhat, onTurnOn }: { onWhat: () => void; onTurnOn: () => void }) {
  return (
    <section className="wl-panel wl-glass-panel" aria-labelledby="invite-title" data-invitation>
      <div className="dash-head"><h2 id="invite-title" className="wl-panel-title">See patterns and speeds</h2></div>
      <div className="share-body">
        <p className="text-ink-2">Anglers who share their catches see which patterns and speeds are working here.</p>
        <div className="share-buttons">
          <button type="button" className="wl-btn wl-glass-control" onClick={onWhat}>What is shared</button>
          <button type="button" className="wl-btn wl-btn-primary" onClick={onTurnOn}>Turn on sharing</button>
        </div>
      </div>
    </section>
  );
}

function Report({ r }: { r: Extract<Data, { state: "report" }> }) {
  const depthMax = Math.max(...r.depth.map((d) => d.n)), depthTotal = r.depth.reduce((t, d) => t + d.n, 0);
  const lureMax = Math.max(...r.lure_types.map((l) => l.n));
  return (
    <>
      <div className="home-now" data-tiles>
        <div className="home-now-tile wl-glass-inner"><span className="wl-label">Anglers</span><p className="home-now-num wl-num">{r.anglers}</p><span className="text-small text-ink-2">Shared a catch</span></div>
        <div className="home-now-tile wl-glass-inner"><span className="wl-label">Catches</span><p className="home-now-num wl-num">{r.catches}</p><span className="text-small text-ink-2">From logged fish</span></div>
        <div className="home-now-tile wl-glass-inner"><span className="wl-label">Newest</span><p className="home-now-num wl-num">{day(r.newest)}</p><span className="text-small text-ink-2">Shown 24 h later</span></div>
      </div>
      {r.species.length ? (
        <ul className="home-targets" aria-label="Species">
          {r.species.map((s) => <li key={s.name}><span className="fish-square" aria-hidden="true" style={{ "--fish": fishColor(s.name) ?? "var(--ink-2)" } as CSSProperties} />{name(SPECIES, s.name)} <span className="font-data text-ink-2">{s.n}</span></li>)}
        </ul>
      ) : null}
      <section className="wl-panel wl-glass-panel catch-card" data-chart="depth">
        <ChartFrame title="Depth fished" source={SOURCE}
          table={{ caption: "Catches by depth fished", head: ["Depth", "Catches"], rows: r.depth.map((d) => [`${d.band} to ${d.band + 20} ft`, ofTotal(d.n, depthTotal)]) }}
          empty={r.depth.length ? null : "No depths in these catches."}>
          <ul className="catch-rows" aria-label="Catches by depth fished, from the surface down">
            {r.depth.map((d) => <Row key={d.band} label={`${d.band}–${d.band + 20} ft`} n={d.n} max={depthMax} total={depthTotal} fade />)}
          </ul>
        </ChartFrame>
      </section>
      <section className="wl-panel wl-glass-panel catch-card" data-chart="lures">
        <ChartFrame title="Lure types" source={SOURCE}
          table={{ caption: "Catches by lure type", head: ["Lure type", "Catches"], rows: r.lure_types.map((l) => [name(LURES, l.name), ofTotal(l.n, r.catches)]) }}>
          <ul className="catch-rows" aria-label="Catches by lure type, most first">
            {r.lure_types.map((l) => <Row key={l.name} label={name(LURES, l.name)} n={l.n} max={lureMax} total={r.catches} />)}
          </ul>
        </ChartFrame>
      </section>
      {r.patterns ? (
        <section className="wl-panel wl-glass-panel catch-card" data-chart="patterns">
          <ChartFrame title="Patterns" source={`${SOURCE} · each angler once per pattern a day`}
            table={{ caption: "Catches by pattern", head: ["Pattern", "Catches"], rows: r.patterns.map((p) => [p.name, ofTotal(p.n, r.pattern_total ?? 0)]) }}
            empty={r.patterns.length ? null : "No patterns named in these catches."}>
            <ul className="catch-rows" aria-label="Catches by pattern, most first">
              {r.patterns.map((p) => (
                <Row key={p.id} label={p.name} n={p.n} max={Math.max(...r.patterns!.map((x) => x.n))} total={r.pattern_total ?? 0}
                  lead={<span className="catch-swatch" aria-hidden="true" style={{ background: swatchParts({ base_color: p.base_color, secondary_color: null, marking: null, finish_types: [] }).body }} />} />
              ))}
            </ul>
          </ChartFrame>
        </section>
      ) : <Locked title="Patterns" />}
      {r.speeds ? (
        <section className="wl-panel wl-glass-panel catch-card" data-chart="speeds">
          <ChartFrame title="Speed at the lure" source={SOURCE}
            table={{ caption: "Catches by speed at the lure", head: ["Speed", "Catches"], rows: r.speeds.map((s) => [`${s.band.toFixed(1)} to ${(s.band + 0.2).toFixed(1)} mph`, s.n]) }}
            empty={r.speeds.length ? null : "No speeds in these catches."}>
            <Bars label="Catches by speed at the lure, in 0.2 mph bands" height={150}
              items={r.speeds.map((s) => ({ key: String(s.band), label: s.band.toFixed(1), value: s.n, mark: String(s.n), tap: `${s.n} ${s.n === 1 ? "catch" : "catches"} at ${s.band.toFixed(1)} to ${(s.band + 0.2).toFixed(1)} mph` }))} />
          </ChartFrame>
        </section>
      ) : <Locked title="Speed at the lure" />}
    </>
  );
}

function Few({ r }: { r: Extract<Data, { state: "few" }> }) {
  return (
    <section className="catches-section" aria-labelledby="few-label" data-few>
      <div className="catches-label"><h2 id="few-label" className="wl-label m-0">From anglers</h2></div>
      <div className="wl-panel wl-glass-panel share-body">
        <p id="few-title" className="font-semibold text-ink">{r.reporters} of the {r.needed} anglers needed have shared here this week</p>
        <span className="catch-steps" role="progressbar" aria-labelledby="few-title" aria-valuemin={0} aria-valuemax={r.needed} aria-valuenow={r.reporters}>
          {Array.from({ length: r.needed }, (_, i) => <span key={i} className={i < r.reporters ? "on" : ""} />)}
        </span>
        <p className="catch-note text-small"><Info size={14} strokeWidth={2.5} aria-hidden="true" /><span>Anglers&apos; catches show once {r.needed} different anglers have shared at {r.port} in {r.window_days} days. Until then, the figures above come from the DNR&apos;s weekly reports.</span></p>
      </div>
    </section>
  );
}

export function CatchesView({ port }: { port: PortInfo }) {
  const [nearby, setNearby] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  const [turning, setTurning] = useState<"idle" | "busy" | "failed">("idle");
  const { read: sharingRead, setOn, deleteShared } = useSharing();
  const explainer = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ port: port.name, ...(nearby ? { nearby: "1" } : {}) });
    try {
      const token = await accessToken().catch(() => null);
      const res = await fetch(`/api/catches?${q}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Catches couldn't load. Try again.");
      setData(body); setError(null);
    } catch (err) { setError((err as Error).message); }
  }, [port.name, nearby]);
  useEffect(() => { void load(); }, [load]);

  const open = () => {
    setExplain(true);
    // The heading takes focus once the explainer is on the page, so a screen reader starts there.
    setTimeout(() => explainer.current?.querySelector<HTMLElement>("#share-title")?.focus(), 30);
  };
  const share = async () => {
    setTurning("busy");
    if (await setOn(true)) { setTurning("idle"); setExplain(false); await load(); } else setTurning("failed");
  };
  // A switch flipped in the settings card changes what this screen may show.
  const flip = async (on: boolean) => { const ok = await setOn(on); if (ok) await load(); return ok; };
  const remove = async () => { const ok = await deleteShared(); if (ok) await load(); return ok; };

  const sharer = data?.sharer ?? false;
  const signedIn = sharingRead.state === "ready";
  return (
    <div className="home-top catches-page">
      <Link href={`/port/${port.slug}`} className="port-back"><ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />{port.name}</Link>
      <header>
        <p className="wl-label">Catches · last 7 days</p>
        <h1 className="text-title-1" tabIndex={-1} data-screen-heading>Working at {port.name}</h1>
      </header>
      <div role="tablist" aria-label="Which ports" className="reports-switch">
        <button type="button" role="tab" aria-selected={!nearby} className="lake-tab m-select" onClick={() => setNearby(false)}>This port</button>
        <button type="button" role="tab" aria-selected={nearby} className="lake-tab m-select" onClick={() => setNearby(true)}>With nearby</button>
      </div>
      {error ? <p role="alert" className="rounded-md bg-alert-soft p-3 text-alert">{error}</p> : null}
      {/* A new port with no figures of its own says which level it is showing (lakes spec, section 11). */}
      {data?.fallback?.label ? <p className="font-semibold text-ink" data-fallback-label={data.fallback.level}>{data.fallback.label}</p> : null}
      {!data && !error ? <LoadingLines label="Loading catches…" lines={5} /> : null}
      {/* What's working from the DNR's reports and the lake model, with or without anglers (docs/CATCHES-DNR.md, 2). */}
      {data && data.state === "few" ? <div className="flex min-w-0 flex-col gap-4" data-dnr-section><DnrRecent season={data.season} /><DnrOffSeason season={data.season} lake={data.lake} port={port.name} /><DnrSeasonChart season={data.season} /><CharterSeason full={data.full} port={port.name} month={data.month} /></div> : null}
      {data?.state === "report" ? (
        <div key={nearby ? "nearby" : "port"} role="tabpanel" aria-label={nearby ? "With nearby" : "This port"} data-dir={nearby ? undefined : "back"} className="flex min-w-0 flex-col gap-3">
          {nearby && data.ports.length > 1 ? <p className="text-small text-ink-2">{data.ports.join(", ")}. A neighbor counts only once {data.needed} anglers shared there too.</p> : null}
          {nearby && data.ports.length === 1 ? <p className="text-small text-ink-2">No neighbor has {data.needed} anglers sharing yet, so this is {port.name} alone.</p> : null}
          <Report r={data} />
          <DnrRecent season={data.season} /><DnrSeasonChart season={data.season} />
          <CharterSeason full={data.full} port={port.name} month={data.month} />
        </div>
      ) : null}
      {data?.state === "few" ? <div key={nearby ? "few-nearby" : "few"} role="tabpanel" aria-label={nearby ? "With nearby" : "This port"}><Few r={data} /></div> : null}
      {data?.fallback?.prompt ? <p className="text-small text-ink-2" data-fallback-prompt>{data.fallback.prompt}</p> : null}
      {data && !sharer && !explain ? <div className="m-value"><Invitation onWhat={open} onTurnOn={open} /></div> : null}
      <div ref={explainer}>
        <Disclosure open={explain}>
          <ShareExplainer signedIn={signedIn} busy={turning === "busy"} failed={turning === "failed"} onNotNow={() => { setExplain(false); setTurning("idle"); }} onShare={() => void share()} />
        </Disclosure>
      </div>
      {sharingRead.state === "ready" && (explain || sharer) ? <div className="m-value"><SharingCard sharing={sharingRead.sharing} setOn={flip} deleteShared={remove} /></div> : null}
      {data?.state === "report" ? <p className="text-small text-ink-2 catch-caveat" data-caveat>{CAVEAT}</p> : null}
    </div>
  );
}
