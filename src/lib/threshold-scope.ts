/**
 * A threshold's value for one port (docs/LAKES-WALLEYE-SPEC.md, section 8). The lookup goes basin, then lake, then the
 * default; at each level a row for the asked species beats a row for every species. With no scoped rows the defaults
 * come back as they are, which is every Lake Michigan port today.
 */
import type { Threshold } from "@recommender/engine";

export interface ThresholdScopeRow { name: string; value: Threshold["value"]; species: string | null; lake: string | null; basin: string | null }
export interface ThresholdScope { lake: string | null; basin: string | null; species?: string | null }

function rank(r: ThresholdScopeRow, s: ThresholdScope): number {
  if (r.species && r.species !== (s.species ?? null)) return -1;
  if (r.basin && r.basin !== s.basin) return -1;
  if (r.lake && r.lake !== s.lake) return -1;
  return (r.basin ? 4 : r.lake ? 2 : 0) + (r.species ? 1 : 0);
}

export function scopedThresholds(defaults: readonly Threshold[], scopes: readonly ThresholdScopeRow[], scope: ThresholdScope): Threshold[] {
  if (!scopes.length) return defaults as Threshold[];
  return defaults.map((t) => {
    let best: ThresholdScopeRow | null = null, bestRank = -1;
    for (const r of scopes) {
      if (r.name !== t.name) continue;
      const k = rank(r, scope);
      if (k > bestRank) { best = r; bestRank = k; }
    }
    return best ? { ...t, value: best.value } : t;
  });
}
