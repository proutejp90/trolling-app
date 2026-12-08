/**
 * Ask Waypoint's answers without a model, and the check every answer passes (docs/ASK-TERN.md, 2 and 3). The kind of
 * question is read from its words; a plan of lookups follows from it; the template answer, the source line and the
 * cards are all built from what the lookups returned. The model's answer, when there is one, is held to the same check.
 */
import { BANNED, numbers, SAFETY, TACKLE, words } from "../agent/checks";
import type { LookupName, LookupResult } from "./lookups";
import type { PlaceTime } from "./place-time";
import { todayLine, type Working } from "./working";
import { weatherHref } from "@/lib/weather-view";

/** "limits" and "notice" are asked only of a port that links out for them (docs/LAKES-WALLEYE-SPEC.md, 12): the answer is a link, never a rule. */
export type QuestionKind = "working" | "conditions" | "fishable" | "log" | "why" | "lures" | "setup" | "limits" | "notice" | "depths";
export interface PlanCall { lookup: LookupName; args: Record<string, unknown> }

/** The most an answer may run to. */
export const MAX_WORDS = 60;

const NOTICE_WORDS = /\b(algae|algal|blooms?|hab|habs|low oxygen|hypoxia|hypoxic|dead zone)\b/;
const LIMIT_WORDS = /\b(limits?|possession|legal|licen[cs]es?|regulations?|regs|keepers?|how many (can|may) i keep|in season|season (open|closed)|closed season)\b/;
/** The jurisdiction a question names. */
export function jurisdictionIn(question: string): string | null {
  const q = question.toLowerCase();
  return /\b(ontario|canada|canadian)\b/.test(q) ? "ON" : /\bohio\b/.test(q) ? "OH" : /\bpennsylvania\b/.test(q) ? "PA" : /\bnew york\b/.test(q) ? "NY" : /\bmichigan\b(?! side)/.test(q) && !/\blake michigan\b/.test(q) ? "MI" : null;
}

/** `links`: the question's port links out for limits and notices, so those two kinds may be read. Lake Michigan's ports do not. */
const LINE_OUT_WORDS = /\b(line out|how far back|how much line|feet back|ft back|let out|how much lead|lead length)\b/;
/** Where the question says the fish are marking: "marks at 24 feet", "marking around 30 ft". */
export function marksIn(question: string): number | null {
  const m = /\bmark(?:s|ing|ed)?\b[^.?!]{0,40}?(\d{1,3})\s*(?:ft|feet|foot|')/i.exec(question);
  return m && Number(m[1]) <= 200 ? Number(m[1]) : null;
}

/** `walleye`: the question's port is a walleye port, where how much line to let out is the angler's own depths. */
export function classify(question: string, opts: { links?: boolean; walleye?: boolean } = {}): QuestionKind {
  const q = ` ${question.toLowerCase().replace(/[’']/g, "'")} `;
  if (opts.walleye && LINE_OUT_WORDS.test(q)) return "depths";
  if (opts.links && NOTICE_WORDS.test(q)) return "notice";
  if (opts.links && LIMIT_WORDS.test(q)) return "limits";
  if (/\b(for me|my log|my passes|my trips|did i|have i|i (caught|ran|had|fished|landed))\b/.test(q)) return "log";
  if (/^\s*why\b|\bwhy\b/.test(q)) return "why";
  // Asking whether the catalog has a lure: "Do you have any UV blue spoons?", "Show me glow flies".
  if (/\b(do you have|have you got|got any|show me|any)\b/.test(q) && /\b(spoons?|flies|fly|flashers?|plugs?|heads?|lures?|dodgers?|baits?|crankbaits?|cranks?|harness(?:es)?)\b/.test(q) && !/\b(working|biting|catching|today|tomorrow)\b/.test(q)) return "lures";
  if (/\b(fishable|rough|choppy|go out|get out|waves?|swells?|small craft|marine forecast|calm enough)\b/.test(q)) return "fishable";
  if (/\b(break|thermocline|temperature|temp|water|surface|wind|weather|conditions|upwelling|cold)\b/.test(q)) return "conditions";
  if (/\b(working|biting|catching|caught|reports?|bite|hot|producing|taking|best)\b/.test(q)) return "working";
  if (/\b(setup|spread|run today|should i run|what to run|recommend)\b/.test(q)) return "setup";
  if (question.trim().split(/\s+/).length <= 6 && !/[?]|\b(what|where|how|when|is|are)\b/.test(q)) return "lures";
  return "working";
}

const LURE_TYPE_WORDS: Record<string, string> = { crankbait: "crankbait", crankbaits: "crankbait", cranks: "crankbait", harness: "crawler_harness", harnesses: "crawler_harness", spoon: "spoon", spoons: "spoon", fly: "flasher_fly", flies: "flasher_fly", flasher: "flasher_fly", flashers: "flasher_fly", meat: "meat_rig", plug: "plug", plugs: "plug" };
/** The plan the keyword router makes. The model's plan, when there is one, replaces it. */
export function keywordPlan(kind: QuestionKind, question: string, place: PlaceTime): PlanCall[] {
  const port = place.port, date = place.date, part = place.part_of_day && place.part_of_day !== "now" ? { part_of_day: place.part_of_day } : {};
  const at = port ? { port, date, ...part } : null;
  // Sonar marks said in the question go to the setup and its reasons, which at a walleye port need them.
  const m = marksIn(question), rec = at ? { ...at, ...(m !== null ? { marks_depth_ft: m } : {}) } : null;
  switch (kind) {
    case "log": {
      const ft = /(\d{1,3})\s*(?:ft|feet|foot|')/i.exec(question);
      const type = words(question).map((w) => LURE_TYPE_WORDS[w]).find(Boolean);
      return [{ lookup: "get_my_log", args: {
        ...(place.port_from === "question" ? { port } : {}), ...(place.month ? { month: place.month } : {}),
        ...(ft ? { depth_min_ft: Math.max(0, Number(ft[1]) - 10), depth_max_ft: Number(ft[1]) + 10 } : {}), ...(type ? { lure_type: type } : {}),
      } }];
    }
    case "lures": return [{ lookup: "search_catalog", args: { text: question.trim() } }];
    case "limits": { const j = jurisdictionIn(question); return port ? [{ lookup: "get_port_links", args: { port, ...(j ? { jurisdiction: j } : {}) } }] : []; }
    case "notice": return port ? [{ lookup: "get_port_links", args: { port, notice: /low oxygen|hypox|dead zone/i.test(question) ? "low_oxygen" : "algae" } }] : [];
    case "depths": return [{ lookup: "get_my_depths", args: { text: question.trim() } }];
    case "why": return rec ? [{ lookup: "explain_recommendation", args: rec }, { lookup: "get_recommendation", args: rec }] : [];
    case "fishable": case "conditions": return at ? [{ lookup: "get_conditions", args: at }] : [];
    case "setup": return rec && at ? [{ lookup: "get_recommendation", args: rec }, { lookup: "get_conditions", args: at }] : [];
    case "working": return rec && at ? [{ lookup: "get_whats_working", args: { port } }, { lookup: "get_conditions", args: at }, { lookup: "get_recommendation", args: rec }] : [];
  }
}

const find = <N extends LookupResult["lookup"]>(rs: readonly LookupResult[], n: N) => rs.find((r): r is Extract<LookupResult, { lookup: N }> => r.lookup === n);
const rng = (r: { min: number; max: number }, unit: string, dash = " to ") => (r.min === r.max ? `${r.min} ${unit}` : `${r.min}${dash}${r.max} ${unit}`);
const lower = (s: string) => (s ? `${s[0]!.toLowerCase()}${s.slice(1)}` : s);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const weekday = (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()]!;
const clip = (text: string) => { const w = text.split(/\s+/); return w.length <= MAX_WORDS ? text : `${w.slice(0, MAX_WORDS).join(" ").replace(/[,;:]$/, "")}.`; };

/** "From 3 DNR reports, Ludington Buoy and the app's rules." Built by the server, never by the model. */
export function sourceLine(rs: readonly LookupResult[], place?: PlaceTime): string {
  const line = sourceParts(rs);
  // A question about a lake or a basin was answered for one port on it: the line says which.
  return place?.port && (place.port_from === "lake" || place.port_from === "basin") ? `For ${place.port}, ${place.port_from === "basin" && place.basin ? `${place.basin.replace(/^the /, "")}${place.lake ? `, ${place.lake}` : ""}` : place.lake ?? "its lake"}.${line ? ` ${line}` : ""}` : line;
}
function sourceParts(rs: readonly LookupResult[]): string {
  const parts: string[] = [];
  const w = find(rs, "get_whats_working")?.data;
  if (w) parts.push(w.reports ? `${w.reports} DNR ${w.reports === 1 ? "report" : "reports"}${w.shared ? ` and shared catches from ${w.shared.anglers} anglers` : ""}` : "DNR reports (none recent)");
  const c = find(rs, "get_conditions")?.data;
  if (c) parts.push(c.source.split(" · ")[0]!);
  if (find(rs, "get_recommendation") || find(rs, "explain_recommendation")) parts.push("the app's rules");
  if (find(rs, "get_my_log")) parts.push("your log");
  if (find(rs, "search_catalog")) parts.push("the catalog");
  if (find(rs, "get_my_depths")) parts.push("your own depths");
  const k = find(rs, "get_port_links")?.data;
  // A limits question reads the agency's page, a notice question the forecast's: one or the other.
  if (k?.link && !k.notice_asked) parts.push(`${k.link.name}'s own page`);
  if (k?.notices.some((n) => n.showing && n.kind === k.notice_asked)) parts.push("the forecast's own page");
  const list = [...new Set(parts)];
  return list.length ? `From ${list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]}.` : "";
}

export interface AskCard {
  kind: "working" | "conditions" | "setup" | "reasons" | "log" | "lures" | "links" | "depths";
  lookup: LookupName; title: string; header: string;
  numbers?: { label: string; value: string }[];
  bands?: { label: string; reports: number }[];
  today_line?: string | null;
  lures?: { name: string; line: string; photo: string | null }[];
  line?: string;
  reasons?: { code: string; text: string }[];
  link: { href: string; label: string };
}

const workingCard = (w: Working, breakFt: number | null, title = "What's working", kind: "working" = "working"): AskCard => ({
  kind, lookup: "get_whats_working", title,
  header: `${w.port} · DNR · last ${w.days_back ?? w.window_days} days`,
  numbers: [
    { label: "Depth", value: w.depth_ft ? rng(w.depth_ft, "ft", "–") : "—" },
    { label: "Water", value: w.water_ft ? rng(w.water_ft, "ft", "–") : "—" },
    { label: "Speed", value: w.speed_mph ? rng(w.speed_mph, "mph", "–") : "—" },
  ],
  bands: w.bands.map((b) => ({ label: `${b.from}–${b.to} ft`, reports: b.reports })),
  today_line: todayLine(w, breakFt),
  lures: [...w.lures.map((l, i) => ({ ...l, order: 0, i })), ...w.colors.map((c, i) => ({ ...c, order: 1, i }))]
    .sort((a, b) => b.reports - a.reports || a.order - b.order || a.i - b.i).map((l) => ({ name: l.name, line: `${l.reports} of ${w.reports} reports`, photo: null })),
  link: { href: `/port/${w.port.toLowerCase().replace(/\.\s*/g, "-").replace(/\s+/g, "-")}/reports`, label: "All reports" },
});

/** The cards an answer was built from, numbered in the Y3 order: what's working, conditions, today's setup. */
export function buildCards(rs: readonly LookupResult[]): AskCard[] {
  const cards: AskCard[] = [];
  const c = find(rs, "get_conditions")?.data, w = find(rs, "get_whats_working")?.data, r = find(rs, "get_recommendation")?.data;
  const why = find(rs, "explain_recommendation")?.data, log = find(rs, "get_my_log")?.data, cat = find(rs, "search_catalog")?.data;
  if (log) cards.push({
    kind: "log", lookup: "get_my_log", title: "My log", header: `Your log${log.filters.length ? ` · ${log.filters.join(" · ")}` : ""}`,
    numbers: [{ label: "Passes", value: String(log.passes) }, { label: "Hits", value: String(log.hits) }, { label: "Hours", value: log.hours.toFixed(1) }],
    bands: log.bands.map((b) => ({ label: `${b.from}–${b.to} ft`, reports: b.hits })),
    lures: log.lures.map((l) => ({ name: l.name, line: `${l.hits} ${l.hits === 1 ? "hit" : "hits"} in ${l.passes} ${l.passes === 1 ? "pass" : "passes"}`, photo: null })),
    link: { href: "/log", label: "Your log" },
  });
  if (why) cards.push({ kind: "reasons", lookup: "explain_recommendation", title: "Why this setup", header: why.first ?? "Today's setup", reasons: [...why.reasons, ...why.dropped.map((d) => ({ code: d.lure_type, text: d.reason }))], link: { href: `/?port=${encodeURIComponent(why.port)}`, label: "Full result" } });
  if (w) cards.push(workingCard(w, c?.break?.min_ft ?? null));
  if (c) cards.push({
    kind: "conditions", lookup: "get_conditions", title: c.day_kind === "today" ? "Conditions today" : `Conditions ${weekday(c.date)}`, header: c.source,
    numbers: [
      ...(c.walleye ? [] : [{ label: "Break", value: c.break ? rng({ min: c.break.min_ft, max: c.break.max_ft }, "ft", "–") : "—" }]),
      { label: "Surface", value: c.surface ? `${c.surface.temp_f} °F` : "—" },
      { label: "Waves", value: c.waves ? `${c.waves.ft} ft` : "—" },
    ],
    link: { href: weatherHref({ port: c.port, side: "forecast" }), label: "Conditions" },
  });
  if (r && r.setups[0]) cards.push({
    kind: "setup", lookup: "get_recommendation", title: "Today's setup", header: `${r.port} · ${r.confidence} confidence`,
    line: `${r.setups[0].lure}, ${r.setups[0].finish} at ${rng(r.setups[0].depth_ft, "ft", "–")}`, link: { href: `/?port=${encodeURIComponent(r.port)}`, label: "Full result" },
  });
  if (cat) cards.push({ kind: "lures", lookup: "search_catalog", title: "Lures", header: `${cat.hits.length} in the catalog`, lures: cat.hits.map((h) => ({ name: h.finish ? `${h.lure}, ${h.finish}` : h.lure, line: h.lure_type, photo: h.photo })), link: { href: "/", label: "Lure details" } });
  const d = find(rs, "get_my_depths")?.data;
  if (d?.lure) cards.push({ kind: "depths", lookup: "get_my_depths", title: "My depths", header: d.lure, lures: d.rows.map((r) => ({ name: r.line, line: r.how, photo: null })), link: { href: "/boat", label: "My boat" } });
  const k = find(rs, "get_port_links")?.data;
  if (k?.link && !k.notice_asked) cards.push({ kind: "links", lookup: "get_port_links", title: "Check current limits", header: `${k.link.name} · ${k.lake}`, link: { href: k.link.url, label: `${k.link.name}'s page` } });
  for (const n of k?.notices ?? []) if (n.showing && n.kind === k!.notice_asked) cards.push({ kind: "links", lookup: "get_port_links", title: n.text, header: k!.lake, link: { href: n.url, label: "The forecast" } });
  return cards;
}

/** The answer written straight from the results, used with no model and whenever the model's answer fails the check. */
export function templateAnswer(kind: QuestionKind, rs: readonly LookupResult[], place: PlaceTime): { answer: string; emphasis: string[]; missing: string[] } {
  const c = find(rs, "get_conditions")?.data, w = find(rs, "get_whats_working")?.data, r = find(rs, "get_recommendation")?.data;
  const why = find(rs, "explain_recommendation")?.data, log = find(rs, "get_my_log")?.data, cat = find(rs, "search_catalog")?.data;
  const missing = [...(w?.missing ?? []), ...(c?.missing ?? []), ...(log?.missing ?? []), ...(r && !r.setups.length ? [`No setup for ${r.port} yet: the result screen needs ${r.questions.includes("depth") ? "the break depth" : r.questions.includes("marks") ? "where the fish are marking on your sonar" : "an answer"} first.`] : [])];
  const alert = c?.alerts[0] ? `${c.alerts[0].event} in effect. ` : "";
  const out = (answer: string, emphasis: string[] = []) => { const a = clip(answer.replace(/\s+/g, " ").trim()); return { answer: a, emphasis: emphasis.filter((e) => a.includes(e)), missing }; };
  switch (kind) {
    case "working": {
      // A walleye port with no report of its own says which level of the new-port order stands in, by its label.
      if (w?.walleye && (!w.reports || !w.depth_ft)) return out(`${w.missing[0] ?? `No report near ${w.port} gives a depth.`}${w.fallback?.label ? ` ${w.fallback.label.replace(/\.$/, "")}.` : ""}`);
      if (!w || !w.reports || !w.depth_ft) return out(w?.missing[0] ?? `No recent reports${place.port ? ` from ${place.port}` : ""}.`);
      const depth = rng(w.depth_ft, "ft");
      if (w.walleye) {
        const lure = w.lures[0] ? `, mostly on ${lower(w.lures[0].name)}${w.colors[0] ? ` in ${lower(w.colors[0].name)}` : ""}` : "";
        return out(`${w.label} near ${w.port} put walleye at ${depth}${w.water_ft ? ` over ${rng(w.water_ft, "ft")} of water` : ""}${lure}. From ${w.reports} ${w.reports === 1 ? "report" : "reports"} in the last ${w.days_back} days.`, [depth]);
      }
      const water = w.water_ft ? ` over ${rng(w.water_ft, "ft")} of water` : "";
      const lure = w.lures[0] ? `, mostly on ${lower(w.lures[0].name)}${w.colors[0] ? ` in ${lower(w.colors[0].name)}` : ""}` : "";
      const line = todayLine(w, c?.break?.min_ft ?? null);
      return out(`${w.port} reports put fish at ${depth}${water}${lure}. From ${w.reports} ${w.reports === 1 ? "report" : "reports"} in the last ${w.days_back} days.${line ? ` ${line}` : ""}`, [depth]);
    }
    case "fishable": {
      if (!c) return out("No forecast for that port and day.");
      const waves = c.waves ? `waves to ${c.waves.ft} ft` : null, wind = c.wind ? `${c.wind.from ? `${c.wind.from} ` : ""}wind ${rng(c.wind.mph, "mph")}` : null;
      const shows = [waves, wind].filter(Boolean).join(" and ");
      return out(`${alert}${shows ? `The ${c.waves?.source === "buoy" ? "buoy and forecast" : "forecast"} for ${c.port} shows ${shows}.` : `No wave or wind forecast for ${c.port} on that day.`} The marine forecast has the detail.`, waves ? [waves] : []);
    }
    case "conditions": {
      if (!c) return out("No conditions for that port and day.");
      if (c.walleye) {
        const facts = [c.surface ? `surface ${c.surface.temp_f} °F` : null, c.wind ? `${c.wind.from ? `${c.wind.from} ` : ""}wind ${rng(c.wind.mph, "mph")}` : null, c.waves ? `waves ${c.waves.ft} ft` : null].filter(Boolean);
        return out(`${alert}${facts.length ? `Off ${c.port}: ${facts.join(", ")}.` : `No readings for ${c.port} on that day.`}`, c.surface ? [`${c.surface.temp_f} °F`] : []);
      }
      const brk = c.break ? `The break is at ${rng({ min: c.break.min_ft, max: c.break.max_ft }, "ft")} (${c.break.source})` : `No break depth for ${c.port} on that day`;
      const facts = [c.surface ? `surface ${c.surface.temp_f} °F` : null, c.wind ? `${c.wind.from ? `${c.wind.from} ` : ""}wind ${rng(c.wind.mph, "mph")}` : null, c.waves ? `waves ${c.waves.ft} ft` : null].filter(Boolean);
      return out(`${alert}${brk}${facts.length ? `, ${facts.join(", ")}` : ""}.`, c.break ? [rng({ min: c.break.min_ft, max: c.break.max_ft }, "ft")] : []);
    }
    case "why": {
      if (!why?.first) return out("No setup to explain for that port and day.");
      const reasons = why.reasons.slice(0, 2).map((x) => x.text.replace(/\.$/, "")).join(". ");
      const dropped = why.dropped.slice(0, 1).map((d) => `${d.lure_type} left out: ${lower(d.reason).replace(/\.$/, "")}.`).join(" ");
      return out(`${why.first} leads. ${reasons ? `${reasons}.` : ""} ${dropped}`);
    }
    case "log": {
      if (!log) return out("Sign in to search your log.");
      if (!log.passes) return out(log.missing[0] ?? "No passes in your log for that.");
      const best = log.lures[0];
      const depth = log.depth_ft ? ` Hits came at ${rng(log.depth_ft, "ft")}.` : "";
      return out(`${log.passes} ${log.passes === 1 ? "pass" : "passes"}${log.filters.length ? ` for ${log.filters.join(", ")}` : ""}: ${log.hits} ${log.hits === 1 ? "hit" : "hits"} in ${log.hours.toFixed(1)} hours.${depth}${best ? ` Most hits on ${best.name} (${best.hits} in ${best.passes}).` : ""}`, log.depth_ft ? [rng(log.depth_ft, "ft")] : []);
    }
    case "lures": return out(cat?.hits.length ? `${cat.hits.length} ${cat.hits.length === 1 ? "match" : "matches"} in the catalog.` : "No lures or colors in the catalog match that.");
    case "setup": {
      const s = r?.setups[0];
      if (!s) return out("No setup for that port and day yet. Answer the questions on the result screen.");
      if (r!.target === "walleye") return out(`Today's top setup at ${r!.port}: ${s.lure}, ${s.finish} at ${rng(s.depth_ft, "ft")}${r!.depth_label ? `, from ${r!.depth_label}` : ""}, ${rng(s.speed_mph, "mph")}.`, [rng(s.depth_ft, "ft")]);
      return out(`Today's top setup at ${r!.port}: ${s.lure}, ${s.finish} at ${rng(s.depth_ft, "ft")}, ${rng(s.speed_mph, "mph")}.`, [rng(s.depth_ft, "ft")]);
    }
    case "depths": {
      const d = find(rs, "get_my_depths")?.data;
      if (!d) return out("Sign in to see your own depths. Waypoint keeps no dive chart of its own.");
      // The angler's own figures, labeled as theirs. With none, the app's one starting line and nothing from a chart.
      if (!d.lure || !d.rows.length) return out(`No depth of your own for that lure yet. ${d.unknown}`);
      return out(`${d.lure}, ${d.label}: ${d.rows.map((r) => r.line).join("; ")}.`, [d.rows[0]!.line]);
    }
    case "limits": {
      const k = find(rs, "get_port_links")?.data;
      const none = "Waypoint does not state limits, seasons or licence rules.";
      if (!k) return out(none);
      if (k.link) return out(`${none} ${k.link.name} sets them for its waters of ${k.lake}: its own page is linked below.`);
      return out(`${none} It has no page yet for ${k.asked ?? "this port"} on ${k.lake}.`);
    }
    case "notice": {
      const k = find(rs, "get_port_links")?.data;
      const kind = k?.notice_asked ?? "algae", name = kind === "algae" ? "algae bloom" : "low oxygen";
      const n = k?.notices.find((x) => x.kind === kind);
      if (!k || !n) return out(`Waypoint has no ${name} forecast notice for ${k?.port ?? place.port ?? "that port"}.`);
      // The spec's status line, and the link. Never where a bloom is, or whether it is where the boat is.
      return out(n.showing ? `${n.text} for ${k.lake}. The forecast's own page, linked below, shows where. Waypoint does not say whether it reaches ${k.port}.` : `No ${name} forecast notice is showing for ${k.port} now.`);
    }
  }
}

/** Every number the lookups returned, with the roundings an answer may use. */
function allowedNumbers(rs: readonly LookupResult[], place: PlaceTime): Set<number> {
  const set = new Set<number>([1, 2, 3]);
  const add = (n: number) => { set.add(n); set.add(Math.round(n)); set.add(Math.round(n * 10) / 10); set.add(Math.round(n / 5) * 5); };
  for (const n of numbers(JSON.stringify(rs))) add(n);
  for (const d of [place.date, ...rs.map((r) => ("date" in (r.input as object) ? String((r.input as { date?: string }).date ?? "") : ""))]) if (d) { set.add(Number(d.slice(8, 10))); set.add(Number(d.slice(0, 4))); }
  return set;
}

/** Problems with an answer; none means it may be shown. */
export function checkAnswer(answer: string, emphasis: readonly string[], rs: readonly LookupResult[], place: PlaceTime, ports: readonly string[] = []): string[] {
  const problems: string[] = [];
  const ok = allowedNumbers(rs, place);
  for (const n of numbers(answer)) if (!ok.has(n)) problems.push(`states ${n}, which no lookup returned`);
  const text = JSON.stringify(rs).toLowerCase();
  for (const w of new Set(words(answer))) if (TACKLE.includes(w) && !text.includes(w.replace(/(e?s)$/, ""))) problems.push(`names "${w}", which no lookup returned`);
  const looked = new Set(rs.flatMap((r) => [String((r.input as { port?: string }).port ?? ""), ...(r.lookup === "get_whats_working" ? r.data.ports : [])]).filter(Boolean).map((p) => p.toLowerCase()));
  if (place.port) looked.add(place.port.toLowerCase());
  for (const p of ports.length ? ports : ["Ludington", "Manistee", "Pentwater", "Muskegon", "Grand Haven", "Holland", "Saugatuck", "South Haven", "St. Joseph", "Frankfort", "Arcadia", "Whitehall", "New Buffalo", "Port Sheldon", "Onekama", "Leland"]) {
    if (new RegExp(`\\b${p.replace(/[.]/g, "\\.?")}\\b`, "i").test(answer) && !looked.has(p.toLowerCase())) problems.push(`names ${p}, which was not looked up`);
  }
  const dates = new Set([place.date, ...rs.map((r) => String((r.input as { date?: string }).date ?? "")).filter(Boolean)]);
  const days = new Set([...dates].map(weekday));
  for (const d of WEEKDAYS) if (new RegExp(`\\b${d}\\b`).test(answer) && !days.has(d)) problems.push(`names ${d}, but the lookups are for ${[...days].join(" or ")}`);
  const months = new Set([...dates].map((d) => MONTHS[Number(d.slice(5, 7)) - 1]!));
  for (const r of rs) if (r.lookup === "get_my_log" && r.input.month) months.add(MONTHS[r.input.month.month - 1]!);
  for (const m of MONTHS) if (new RegExp(`\\b${m}\\b`).test(answer) && !months.has(m)) problems.push(`names ${m}, which was not looked up`);
  for (const re of [...BANNED, ...SAFETY, /\b(you should|don't go|do not go|stay home|go out today|worth the trip)\b/i]) if (re.test(answer)) problems.push(`gives advice the lookups do not support (${re.source})`);
  // A walleye depth is said with where it came from (docs/LAKES-WALLEYE-SPEC.md, 12): the label of a lookup that returned one.
  const rec = find(rs, "get_recommendation")?.data, work = find(rs, "get_whats_working")?.data;
  const own = find(rs, "get_my_depths")?.data;
  if ((rec?.target === "walleye" || work?.walleye || own) && /\d\s*(ft|feet|foot)\b/i.test(answer)) {
    const labels = [rec?.depth_ft ? rec.depth_label : null, work?.depth_ft ? work.label : null, find(rs, "get_my_log")?.data.depth_ft ? "your log" : null, own?.rows.length ? own.label : own ? "Depth unknown" : null].filter((l): l is string => Boolean(l));
    if (!labels.some((l) => answer.toLowerCase().includes(l.toLowerCase()))) problems.push(labels.length ? `states a depth without saying where it came from (${labels.join(" or ")})` : "states a depth, and no lookup returned one");
  }
  const count = answer.trim().split(/\s+/).filter(Boolean).length;
  if (count > MAX_WORDS) problems.push(`is ${count} words; the most is ${MAX_WORDS}`);
  for (const e of emphasis) if (!answer.includes(e)) problems.push(`emphasis "${e}" is not in the answer`);
  return problems;
}

export { find as findResult, clip as clipWords };
