export interface ZoneBand { kind: "warm" | "target" | "cold"; label: string; from: number; to: number }

/**
 * Waterline's ZoneBar: warm, target and cold bands with a marker for where the lure runs. The
 * bands come from the caller, who has them from the engine or a measured profile. This component
 * never works one out. Every band is labelled under the bar, so the bar alone never carries the meaning.
 */
export function ZoneBar({ label, bands, marker, describe }: {
  label: string; bands: ZoneBand[];
  /** Where the lure runs, in the bands' own unit. Left out, no marker is drawn. */
  marker?: number | null;
  /** The bands and the marker in words, for anyone who cannot see the bar. */
  describe: string;
}) {
  const shown = bands.filter((b) => b.to > b.from).slice(0, 3);
  if (!shown.length) return null;
  const start = shown[0]!.from, end = shown.at(-1)!.to, span = end - start;
  const at = marker === null || marker === undefined ? null : Math.min(100, Math.max(0, ((marker - start) / span) * 100));
  return (
    <div className="wl-zone" role="img" aria-label={describe}>
      <span className="wl-label">{label}</span>
      <div className="wl-zone-marker">{at === null ? null : <i style={{ left: `${at}%` }} />}</div>
      <div className="wl-zone-bar">{shown.map((b) => <span key={b.kind} className={`wl-zone-${b.kind}`} style={{ flex: b.to - b.from }} />)}</div>
      <div className="wl-zone-legend">
        {shown.map((b) => <span key={b.kind} className={b.kind === "target" ? "text-small font-semibold text-ink" : "text-small text-ink-2"}>{b.label}</span>)}
      </div>
    </div>
  );
}
