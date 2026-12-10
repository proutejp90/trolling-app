/**
 * Server-side checks on a summary the model wrote (docs/AI-SUMMARIES.md, 1.5 and 1.6). Any problem rejects
 * it: the app asks once more, then shows the template. A summary may state only what the facts hold, may
 * not touch a forecast or an alert, may not name a lure or colour the engine did not return, and may not
 * advise on safety or promise a catch.
 */
import { REASONS, TYPE_NAME } from "@/lib/reasons";
import { BANNED, FISH, fishWords, numbers, SAFETY, TACKLE, words } from "../agent/checks";
import { SPECIES_NAME } from "../reports/use";
import type { BriefFacts, DigestFacts } from "./facts";
import type { BriefOutput, DigestOutput } from "./schema";

/** Forecasts and alerts are shown from stored data, never in AI words. */
const ALERT = /\b(alerts?|warnings?|advisor(?:y|ies)|gales?|storms?|watches)\b/i;
const FORECAST = /\bforecasts?\b/i;
const OTHER_LAKES = ["Lake Michigan", "Lake Huron", "Lake Erie", "Lake St. Clair", "Lake Ontario", "Lake Superior"];
const sentences = (text: string) => (text.trim().match(/[.!?](\s|$)/g) ?? []).length || 1;

/** Numbers a summary may state: every number in its facts, rounded, and a depth to the nearest 5 or 10 ft. */
class Allowed {
  readonly set = new Set<number>();
  add(...ns: (number | null | undefined)[]) {
    for (const n of ns) if (typeof n === "number" && Number.isFinite(n)) { this.set.add(n); this.set.add(Math.round(n)); this.set.add(Math.abs(Math.round(n))); this.set.add(Math.abs(n)); }
  }
  depth(min: number | null | undefined, max: number | null | undefined = min) {
    for (const d of [min, max]) if (typeof d === "number") { this.add(d); this.set.add(Math.round(d / 5) * 5); this.set.add(Math.round(d / 10) * 10); }
    if (typeof min === "number" && typeof max === "number") { this.add((min + max) / 2); this.set.add(Math.round((min + max) / 10) * 5); }
  }
  date(iso: string | null | undefined) { if (iso) this.add(Number(iso.slice(8, 10)), Number(iso.slice(0, 4))); }
}

function common(label: string, text: string, okNumbers: Set<number>, fish: Set<string>, tackle: Set<string>, problems: string[]) {
  for (const n of numbers(text)) if (!okNumbers.has(n)) problems.push(`${label}: states ${n}, which is not in the facts`);
  for (const re of BANNED) if (re.test(text)) problems.push(`${label}: promises a catch (${re.source})`);
  for (const re of SAFETY) if (re.test(text)) problems.push(`${label}: gives safety or navigation advice (${re.source})`);
  if (ALERT.test(text)) problems.push(`${label}: mentions a weather alert; alerts are shown from stored data, never in a summary`);
  for (const w of words(text)) {
    if (FISH.includes(w) && !fish.has(w)) problems.push(`${label}: names ${w}, which is not a target this time of year`);
    if (TACKLE.includes(w) && !tackle.has(w)) problems.push(`${label}: mentions "${w}", which the engine did not return`);
  }
}
const plural = (ws: Iterable<string>) => new Set([...ws].flatMap((w) => [w, `${w}s`, w.replace(/s$/, ""), w === "fly" ? "flies" : w]));

/** Words that reassure about the water, refused while a weather alert is in force. */
const CALM_WORDS = /\b(calm|light|easy|gentle|quiet|settled|mild)\b/i;
/** The headline also may not say steady; in the brief "steady" and "flat" can be about the temperature, which is fine. */
const CALM_HEADLINE = /\b(calm|light|steady|easy|gentle|quiet|settled|mild|flat)\b/i;
/** A weather alert named in AI words. */
const ALERT_WORDS = /\b(small craft|gale|advisory|warning)\b/i;
export function checkBrief(out: BriefOutput, f: BriefFacts): string[] {
  const problems: string[] = [];
  const ok = new Allowed();
  ok.add(f.reading_age_hours, f.surface?.temp_f, f.surface?.change_24h_f, f.surface?.change_7d_f, f.break?.temp_f, f.wind_now?.speed_mph,
    f.wind_run?.hours, f.wind_run?.of_hours, f.waves_ft, 24, 7, 6);
  ok.depth(f.break?.min_ft, f.break?.max_ft);
  ok.date(f.date);
  ok.add(f.walleye?.chop?.height_ft, f.walleye?.chop?.period_s);
  const fish = fishWords(f.season.targets);
  const fired = new Map(f.fired_rules.map((r) => [r.code, r]));

  const conditionsText = [out.headline, out.brief, out.what_changed ?? ""].join(" ");
  if (out.headline.trim().split(/\s+/).length > 8) problems.push("headline: more than 8 words");
  // Under a red advisory row the words may not reassure, and the alert stays out of AI words (docs/AI-SUMMARIES.md, 2.3).
  if (f.alert_in_force) {
    for (const [field, text, words] of [["headline", out.headline, CALM_HEADLINE], ["brief", out.brief, CALM_WORDS]] as const) {
      // "First light" and "low light" are times and skies, not the water.
      const calm = text.replace(/\b(first|low) light\b/gi, "").match(words);
      if (calm) problems.push(`${field}: alert in force: "${calm[1]!.toLowerCase()}"`);
    }
  }
  if (ALERT_WORDS.test(conditionsText)) problems.push("names the alert, which shows from stored data");
  if (sentences(out.brief) > 3) problems.push("brief: more than three sentences");
  if (out.what_changed && sentences(out.what_changed) > 1) problems.push("what changed: more than one sentence");
  common("headline", out.headline, ok.set, fish, new Set(), problems);
  common("brief", out.brief, ok.set, fish, new Set(), problems);
  if (out.what_changed) common("what changed", out.what_changed, ok.set, fish, new Set(), problems);

  if (out.fishing_meaning) {
    if (f.place === "home" || !f.fired_rules.length) problems.push("For the spread: there are no fired rules here, so it must be null");
    else {
      const m = out.fishing_meaning;
      if (sentences(m.text) > 1) problems.push("For the spread: more than one sentence");
      for (const code of m.rule_codes) if (!fired.has(code)) problems.push(`For the spread: cites ${code}, which did not fire for this setup`);
      const tackle = plural(m.rule_codes.flatMap((c) => words(fired.get(c)?.says ?? REASONS[c] ?? "")));
      const ruleFish = fishWords([...f.season.targets, ...m.rule_codes.map((c) => fired.get(c)?.says ?? "")]);
      common("For the spread", m.text, ok.set, ruleFish, tackle, problems);
    }
  }

  // A walleye port's brief names its lake and basin, in the port's own words for the water, and no other lake's fish.
  if (f.walleye) {
    const w = f.walleye, all = [conditionsText, out.fishing_meaning?.text ?? ""].join(" ");
    const has = (name: string) => conditionsText.toLowerCase().includes(name.toLowerCase());
    if (!has(w.lake)) problems.push(`brief: does not name ${w.lake}`);
    if (w.basin && !has(w.basin)) problems.push(`brief: does not name the ${w.basin}`);
    for (const lake of OTHER_LAKES) if (lake.toLowerCase() !== w.lake.toLowerCase() && new RegExp(`\\b${lake}\\b`, "i").test(all)) problems.push(`brief: names ${lake}, which is not this port's lake`);
    if (/\bmurk/i.test(all)) problems.push('brief: says "murky"; a walleye port says "muddy"');
    if (/\b(salmon|trout)\b/i.test(all)) problems.push("brief: names salmon or trout at a walleye port");
    if (!w.chop && /\b(chop|choppy|steep)\b/i.test(all)) problems.push("brief: calls the waves steep or chop, which the facts do not say");
    for (const word of ["clear", "stained", "muddy"]) if (new RegExp(`\\b${word}\\b`, "i").test(conditionsText) && w.clarity?.toLowerCase() !== word && !(word === "clear" && /\bclear (sky|skies)\b/i.test(conditionsText))) problems.push(`brief: says the water is ${word}, which the facts do not say`);
  }

  // Where the temperature came from, said in the one place an angler reads it.
  const forecastDay = f.day_kind === "forecast";
  const modeled = f.break?.modeled || f.surface?.source === "modeled";
  if (forecastDay) {
    if (!FORECAST.test(conditionsText)) problems.push("brief: the temperatures for this date are forecast, and the text does not say so");
  } else {
    if (FORECAST.test(conditionsText) || (out.fishing_meaning && FORECAST.test(out.fishing_meaning.text))) problems.push("brief: talks about a forecast; forecasts are shown from stored data, never in a summary");
    if (modeled && !/\bmodel/i.test(conditionsText)) problems.push("brief: the temperature is modeled, and the text does not say so");
  }
  if (f.readings_old && !/\b(old|ago)\b/i.test(conditionsText)) problems.push(`brief: the newest reading is ${f.reading_age_hours} hours old, and the text does not say so`);
  if (/[!]/.test(JSON.stringify(out))) problems.push("uses an exclamation mark");
  return problems;
}

export function checkDigest(out: DigestOutput, f: DigestFacts): string[] {
  const problems: string[] = [];
  const ok = new Allowed();
  ok.add(f.report_count, f.reports.length, f.window_days, f.app?.anglers, f.app?.catches);
  ok.depth(f.depth_ft?.min, f.depth_ft?.max);
  for (const r of f.reports) { ok.depth(r.lure_depth_min_ft, r.lure_depth_max_ft); ok.depth(r.water_depth_min_ft, r.water_depth_max_ft); ok.date(r.report_date); }
  ok.depth(f.app?.depth_ft?.min, f.app?.depth_ft?.max);
  ok.date(f.app?.first); ok.date(f.app?.last); ok.date(f.newest_report);
  const fish = fishWords(f.species.map((s) => SPECIES_NAME[s] ?? s.replace(/_/g, " ")));
  for (const w of ["salmon", "trout"]) fish.add(w);
  const tackle = plural([...f.reports.flatMap((r) => words(r.lures.join(" "))), ...f.lure_types.flatMap((t) => words(TYPE_NAME[t as keyof typeof TYPE_NAME] ?? t))]);
  if (sentences(out.digest) > 3) problems.push("digest: more than three sentences");
  common("digest", out.digest, ok.set, fish, tackle, problems);
  if (FORECAST.test(out.digest)) problems.push("digest: talks about a forecast");
  if (/[!]/.test(out.digest)) problems.push("uses an exclamation mark");
  return problems;
}
