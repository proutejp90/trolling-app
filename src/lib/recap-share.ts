/**
 * What the recap's share image says (docs/VOICE-AND-RECAP.md, part 2). The headline, the totals and the port, always.
 * Exact times and lure names only when the angler switches them on. Position never: the facts hold none.
 */
import type { RecapFacts } from "@/server/recap/facts";

export interface ShareOptions { lures: boolean; times: boolean }

export function shareLines(fields: { headline: string }, f: RecapFacts, o: ShareOptions): { title: string; lines: string[] } {
  const lureLabels = f.groups.filter((g) => g.kind === "lure").map((g) => g.label.toLowerCase());
  const namesLure = lureLabels.some((l) => l && fields.headline.toLowerCase().includes(l));
  const title = !o.lures && namesLure ? `A day at ${f.port}` : fields.headline;
  const date = new Date(`${f.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const lines = [`${f.port} · ${date}`, `${plural(f.hits, "hit")} · ${f.landed} landed · ${plural(f.hours, "hour")}`];
  if (o.times && f.first_hit) lines.push(f.first_hit === f.last_hit ? `Hit at ${f.first_hit}` : `Hits from ${f.first_hit} to ${f.last_hit}`);
  const best = f.groups.find((g) => g.key === f.worked.find((k) => k.startsWith("lure:")));
  if (o.lures && best) lines.push(`Best: ${best.label}, ${plural(best.hits, "hit")}`);
  return { title, lines };
}
