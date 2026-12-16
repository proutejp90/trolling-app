"use client";
/**
 * Usually, by month: what the DNR's charter logs give at a port, month by month (docs/CHARTER-MONTHS.md).
 * The rates are Waypoint's calculation from data derived from the Michigan DNR, and the card says so.
 */
import Link from "next/link";
import { ChartFrame } from "@/components/charts/frame";
import { HeatGrid, type HeatCell } from "@/components/charts/heat-grid";
import { CHARTER_FISH, FISH_NAMES, MONTH_NAMES, monthLine, rateStep, type Usual } from "@/lib/charter";

const short = (m: number) => MONTH_NAMES[m - 1]!.slice(0, 3);
const num = (n: number) => n.toLocaleString("en-US");
/** Some fish, but under 0.1 per 100 hours once rounded, reads "<0.1", never 0. */
const rate = (n: number) => (n >= 10 ? `${Math.round(n)}` : n < 0.1 ? "<0.1" : `${Math.round(n * 10) / 10}`);

export function CharterUsual({ usual, port, month }: { usual: Usual | null; port: string; /** 1 to 12, the port's month today. */ month: number }) {
  if (!usual) return null;
  const shown = usual.months.filter((m) => m.shown);
  const fish = CHARTER_FISH.filter((f) => shown.some((m) => m.species.some((s) => s.species === f)));
  const years = usual.from_year === usual.to_year ? `${usual.to_year}` : `${usual.from_year}–${usual.to_year}`;
  const cells: HeatCell[] = shown.flatMap((m) => m.species.filter((s) => fish.includes(s.species as (typeof fish)[number])).map((s) => ({
    row: FISH_NAMES[s.species]!, col: short(m.month), step: rateStep(s.per100), text: rate(s.per100),
    tap: `${port}, ${MONTH_NAMES[m.month - 1]}: ${rate(s.per100)} ${FISH_NAMES[s.species]} per 100 angler hours (${num(s.fish)} fish in ${num(m.hours)} hours, ${m.years} years)`,
  })));
  const thin = usual.months.filter((m) => !m.shown).map((m) => short(m.month));
  return (
    <section className="wl-panel wl-glass-panel dnr-card" aria-labelledby="charter-usual" data-charter-usual>
      <div className="dnr-head">
        <h2 id="charter-usual" className="wl-label m-0">Usually, by month</h2>
        <span className="font-data text-label-sm text-ink-3">Charter logs · {years}</span>
      </div>
      <p className="text-ink" data-charter-now>{monthLine(usual, month)}</p>
      <ChartFrame title="Fish per 100 angler hours" hint="Tap a number" empty={shown.length ? null : `Too few charter hours at ${port} to give a rate.`}
        source={`Data derived from the Michigan Department of Natural Resources · charter logs ${years}. The rates are Waypoint's calculation: kept and released fish over angler hours.`}
        table={{ caption: `Charter fish per 100 angler hours at ${port}, by month`, head: ["Month", "Hours", ...fish.map((f) => FISH_NAMES[f]!)],
          rows: shown.map((m) => [MONTH_NAMES[m.month - 1]!, num(m.hours), ...fish.map((f) => { const s = m.species.find((x) => x.species === f); return s ? rate(s.per100) : "0"; })]) }}>
        <HeatGrid rows={fish.map((f) => FISH_NAMES[f]!)} cols={shown.map((m) => short(m.month))} cells={cells}
          label={`Charter fish per 100 angler hours at ${port}, by month`} rowTitle="Fish" colTitle="Month" />
      </ChartFrame>
      <p className="text-small text-ink-2">An angler hour is one person fishing for one hour.{thin.length ? ` ${thin.join(", ")}: too few charter hours to give a rate.` : ""}</p>
      <p className="m-0 text-small"><Link href="/sources" className="inline-flex h-touch items-center text-lume-text underline underline-offset-2" data-sources-link>About this data</Link></p>
    </section>
  );
}
