"use client";

import { nearestIndex } from "@/lib/chart-math";
import type { Timeline } from "@/lib/log-charts";
import { TAP_HINT, TapLabel, useTap, useWidth } from "./tap";

/**
 * A trip along its own clock: a row per line, a bar per pass, a mark where each hit came.
 * A fish landed is a filled dot and a hit that was lost is an empty ring, so shape tells them
 * apart, not colour. Probe readings are ticks above the rows. Lines are told apart by their names.
 */
export function TripTimeline({ timeline, label }: { timeline: Timeline; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const ROW = 48, PROBE = timeline.probes.length ? 48 : 0, FOOT = 22, PAD = 6;
  // One list of everything that can be read: the probe readings, then each row's passes.
  const marks = [...timeline.probes.map((p) => ({ tap: p.tap })), ...timeline.rows.flatMap((r) => r.passes.map((p) => ({ tap: p.tap })))];
  const tap = useTap(marks.length);
  const x = (f: number) => PAD + f * (width - PAD * 2);
  const height = PROBE + timeline.rows.length * ROW + FOOT;
  const text = { fontSize: 12, fontFamily: "var(--font-data)" } as const;
  let offset = timeline.probes.length;
  const rows = timeline.rows.map((r, i) => { const first = offset; offset += r.passes.length; return { ...r, first, top: PROBE + i * ROW }; });
  const chosen = tap.at === null ? null : tap.at < timeline.probes.length
    ? { x: x(timeline.probes[tap.at]!.at), y: 26 }
    : (() => { const row = rows.find((r) => tap.at! >= r.first && tap.at! < r.first + r.passes.length)!, p = row.passes[tap.at! - row.first]!; return { x: (x(p.from) + x(p.to)) / 2, y: row.top + ROW - 2 }; })();
  return (
    <div ref={(el) => { ref.current = el; tap.root.current = el; }} className="viz-plot" role="group" tabIndex={0} aria-label={`${label}. ${TAP_HINT}`} onKeyDown={tap.onKeyDown}>
      <svg viewBox={`0 0 ${width} ${height}`} height={height}>
        {timeline.ticks.map((t) => <line key={t.label} x1={x(t.at)} x2={x(t.at)} y1={PROBE} y2={height - FOOT} stroke="var(--glass-hair)" strokeWidth="1" />)}
        {PROBE ? (
          <g>
            <text x={PAD} y={12} fill="var(--ink-3)" {...text} aria-hidden="true">PROBE</text>
            {timeline.probes.map((p, i) => <line key={i} data-probe x1={x(p.at)} x2={x(p.at)} y1={18} y2={34} stroke={tap.at === i ? "var(--ink)" : "var(--ink-2)"} strokeWidth="3" strokeLinecap="round" />)}
            <rect data-tap x={0} y={0} width={Math.max(48, width)} height={PROBE} fill="transparent"
              onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); tap.pick(nearestIndex(timeline.probes.map((p) => x(p.at)), e.clientX - box.left)); }} />
          </g>
        ) : null}
        {rows.map((r) => (
          <g key={r.line} data-line={r.line}>
            <text x={PAD} y={r.top + 13} fontSize="13" fontWeight="600" fill="var(--ink)" fontFamily="var(--font-ui)">{r.line}</text>
            {r.passes.map((p, k) => {
              const left = x(p.from), w = Math.max(3, x(p.to) - left - 2);
              return (
                <g key={p.id}>
                  <rect className="wc-bar" x={left} y={r.top + 20} width={w} height={20} rx="4" stroke={tap.at === r.first + k ? "var(--ink)" : "none"} strokeWidth="1.5" />
                  {w >= p.name.length * 6.4 + 10 ? <text x={left + 5} y={r.top + 34} fontWeight="600" fill="var(--lume-ink)" aria-hidden="true" {...text}>{p.name}</text> : null}
                </g>
              );
            })}
            {r.hits.map((h, k) => (
              <g key={k} data-hit={h.landed ? "landed" : "lost"} aria-hidden="true">
                <circle cx={x(h.at)} cy={r.top + 30} r="7" fill="var(--surface-2)" />
                {h.landed ? <circle cx={x(h.at)} cy={r.top + 30} r="5" fill="var(--lume)" stroke="var(--lume-edge)" strokeWidth="1" /> : <circle cx={x(h.at)} cy={r.top + 30} r="4" fill="var(--surface-2)" stroke="var(--lume-text)" strokeWidth="2.5" />}
              </g>
            ))}
            <rect data-tap x={0} y={r.top} width={Math.max(48, width)} height={ROW} fill="transparent"
              onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); const k = nearestIndex(r.passes.map((p) => (x(p.from) + x(p.to)) / 2), e.clientX - box.left); if (k >= 0) tap.pick(r.first + k); }} />
          </g>
        ))}
        <g aria-hidden="true">
          {timeline.ticks.map((t, i, all) => <text key={t.label} x={x(t.at)} y={height - 6} textAnchor={i === 0 && x(t.at) < 24 ? "start" : i === all.length - 1 && x(t.at) > width - 24 ? "end" : "middle"} fill="var(--ink-3)" {...text}>{t.label}</text>)}
        </g>
      </svg>
      {tap.at !== null && chosen ? <TapLabel x={chosen.x} y={chosen.y} width={width}>{marks[tap.at]!.tap}</TapLabel> : null}
    </div>
  );
}

/** What the marks mean, in words beside their shapes. */
export function TimelineLegend({ probes }: { probes: boolean }) {
  const mark = "inline-block shrink-0";
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-small text-ink-2">
      <li className="flex items-center gap-1.5"><svg className={mark} width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="var(--lume)" stroke="var(--lume-edge)" strokeWidth="1" /></svg>Landed</li>
      <li className="flex items-center gap-1.5"><svg className={mark} width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4" fill="none" stroke="var(--lume-text)" strokeWidth="2.5" /></svg>Hit, lost</li>
      {probes ? <li className="flex items-center gap-1.5"><svg className={mark} width="14" height="14" aria-hidden="true"><line x1="7" x2="7" y1="1" y2="13" stroke="var(--ink-2)" strokeWidth="3" strokeLinecap="round" /></svg>Probe reading</li> : null}
    </ul>
  );
}
