/**
 * The phone's own parser (docs/VOICE-AND-RECAP.md, part 1, "How it works" 2). It handles the short commands a
 * troller says with a fish on, and needs no signal: fish on, landed, lost, pulled, raise, lower, speed, temperature,
 * a note and a correction. A sentence it cannot place in full goes whole to the model, so nothing is split between
 * the two and no half-understood command is saved.
 *
 * Spoken words are the angler's own and are only ever matched against fixed patterns here.
 */
import { speciesIn, type Parsed, type VoiceAction, type VoiceTarget } from "./types";

const ONES: Record<string, number> = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** "forty five" is 45, "one hundred fifty" is 150, "two point four" is 2.4. Speech engines mostly give digits; this covers the rest. */
export function spokenNumbers(text: string): string {
  const words = text.split(/(\s+)/);
  const out: string[] = [];
  let i = 0;
  const isNum = (w: string) => w.toLowerCase() in ONES || w.toLowerCase() in TENS || w.toLowerCase() === "hundred";
  while (i < words.length) {
    const w = words[i]!;
    if (!isNum(w) || (w.toLowerCase() === "oh")) { out.push(w); i++; continue; }
    // Read a run of number words (spaces between them), with "hundred" and an optional "point" decimal.
    let value = 0, current = 0, j = i, seen = false;
    const word = (k: number) => words[k]?.toLowerCase() ?? "";
    while (j < words.length) {
      const t = word(j);
      if (t in ONES) { current += ONES[t]!; seen = true; }
      else if (t in TENS) { current += TENS[t]!; seen = true; }
      else if (t === "hundred" && seen) { current *= 100; }
      else if (/^\s+$/.test(words[j]!)) { j++; continue; }
      else break;
      j++;
    }
    value += current;
    // Trailing spaces belong to what follows.
    while (j > i && /^\s+$/.test(words[j - 1]!)) j--;
    let text2 = String(value);
    // "point four": a decimal.
    if (word(j + 1) === "point" && word(j + 3) in ONES) { text2 += `.${ONES[word(j + 3)]}`; j += 4; }
    out.push(text2);
    i = j;
  }
  return out.join("");
}

/**
 * What follows "Hey Waypoint", or null when the wake phrase was not said (and nothing is kept). Speech engines write the
 * name as "waypoint", "way point" or "way-point", so all three wake it; the old name "Hey Tern" no longer does.
 */
export function stripWake(text: string): string | null {
  const m = /\bhey,?\s+way[\s-]?points?\b[\s,.:!]*(.*)$/i.exec(text);
  const rest = m?.[1]?.trim();
  return rest ? rest : null;
}

interface Ctx { lines: string[]; down: string[]; target?: VoiceTarget }
type LineMatch = { line: string } | { options: string[] } | null;

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);

/**
 * The trip's line a phrase names. Only words that appear in some line name count, so "the port one" reads as "port".
 * One line holding all those words is the line; several are offered; none is no line.
 */
function matchLine(phrase: string, ctx: Ctx, fallbackToDown: boolean): LineMatch {
  const vocab = new Set(ctx.lines.flatMap((l) => words(l)));
  const said = words(phrase.replace(/\bstar\s*board\b/gi, "starboard").replace(/\bstbd\b/gi, "starboard")).filter((w) => vocab.has(w));
  if (!said.length) {
    if (!fallbackToDown) return null;
    if (ctx.down.length === 1) return { line: ctx.down[0]! };
    return ctx.down.length ? { options: ctx.down } : null;
  }
  const hits = ctx.lines.filter((l) => said.every((w) => words(l).includes(w)));
  if (hits.length === 1) return { line: hits[0]! };
  return hits.length ? { options: hits } : null;
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;

/** One clause: the words from one command word to the next. Returns null when the clause is not one the phone knows. */
function clause(raw: string, ctx: Ctx): { action: VoiceAction; options?: string[] } | null {
  const c = raw.trim().replace(/[.!?]+$/, "");
  const lc = c.toLowerCase();
  let m: RegExpExecArray | null;

  if ((m = /^(?:fish on|hook ?up|hit on|got a hit)\b[\s,]*(?:on\s+)?(?:the\s+)?(.*)$/.exec(lc))) {
    const line = matchLine(m[1]!, ctx, true);
    if (m[1]!.trim() && !line) return null;
    if (!line) return null;
    return "line" in line ? { action: { intent: "fish_on", line: line.line } } : { action: { intent: "fish_on", line: null }, options: line.options };
  }
  if ((m = /^(landed|in the (?:box|boat|net)|netted|got (?:it|him|her))\b(.*)$/.exec(lc))) {
    const rest = m[2]!;
    const weight = new RegExp(`${NUM}\\s*(?:pounds?|lbs?|lb)\\b`).exec(rest);
    const species = speciesIn(rest, ctx.target);
    // Anything else in the clause is something the phone does not know: let the model read it.
    const left = rest.replace(new RegExp(`(?:about|around|maybe)?\\s*${NUM}\\s*(?:pounds?|lbs?|lb)\\b`), " ").replace(/\b(a|an|the|nice|big|small|little|fish|salmon|trout)\b/g, " ");
    if (ctx.target === "walleye") {
      // "salmon" and "trout" are not fish this trip names: those words go to the model too.
      if (/\b(salmon|trout)\b/.test(rest) || words(left).some((w) => !/^walleyes?$/.test(w))) return null;
    } else if (words(left).some((w) => !speciesIn(w) && !/^(king|kings|chinook|coho|silver|steelhead|steelie|laker|lake|brown|browns|atlantic|pink)s?$/.test(w))) return null;
    return { action: { intent: "outcome", landed: true, ...(species ? { species } : {}), ...(weight ? { weight_lb: Number(weight[1]) } : {}) } };
  }
  if ((m = /^(lost(?: it| him| her| one)?|missed(?: it)?|came off|shook (?:it|off))\s*$/.exec(lc))) {
    return { action: { intent: "outcome", landed: false } };
  }
  if ((m = /^(?:pulled|pull|reeled in|brought up|cleared)\s+(?:the\s+)?(.+?)(?:[\s,]+(?:nothing|no hit|no fish|empty))?$/.exec(lc))) {
    const line = matchLine(m[1]!, ctx, false);
    if (!line) return null;
    return "line" in line ? { action: { intent: "pull_line", line: line.line } } : { action: { intent: "pull_line", line: null }, options: line.options };
  }
  if ((m = new RegExp(`^(?:raise|lower|drop|move|bring)\\s+(?:the\\s+)?(.+?)\\s+(?:up\\s+|down\\s+)?to\\s+${NUM}(?:\\s*(?:feet|foot|ft))?$`).exec(lc))) {
    const line = matchLine(m[1]!, ctx, false);
    if (!line) return null;
    const depth = Number(m[2]);
    return "line" in line ? { action: { intent: "change_line", line: line.line, depth_ft: depth } } : { action: { intent: "change_line", line: null, depth_ft: depth }, options: line.options };
  }
  // A walleye line is let out a number of feet: "port board 40 back", "let the port board out to 60 back".
  if (ctx.target === "walleye" && (m = new RegExp(`^(?:(?:put|set|let|run|move)\\s+)?(?:the\\s+)?(.+?)\\s+(?:out\\s+)?(?:to\\s+|at\\s+)?${NUM}(?:\\s*(?:feet|foot|ft))?\\s+back$`).exec(lc))) {
    const line = matchLine(m[1]!, ctx, false);
    // Any word that is not part of the line's name is something else being said: the model reads it.
    const vocab = new Set(ctx.lines.flatMap((l) => words(l)));
    if (!line || words(m[1]!.replace(/\bstar\s*board\b/g, "starboard").replace(/\bstbd\b/g, "starboard")).some((w) => !vocab.has(w) && w !== "one" && w !== "line" && w !== "rod")) return null;
    const setting = { back_ft: Number(m[2]), diver_setting: null, copper_ft: null, leadcore_colors: null };
    return "line" in line ? { action: { intent: "change_line", line: line.line, setting } } : { action: { intent: "change_line", line: null, setting }, options: line.options };
  }
  if ((m = new RegExp(`^speed(?:\\s+(?:at|on)\\s+the\\s+(?:ball|lure|weight|cannonball|probe))?\\s+(?:is\\s+|at\\s+|of\\s+|=\\s*)?${NUM}(?:\\s*(?:mph|miles an hour))?$`).exec(lc))) {
    return { action: { intent: "probe_speed", speed_mph: Number(m[1]) } };
  }
  if ((m = new RegExp(`^${NUM}\\s*(?:degrees?|°)(?:\\s*f)?\\s+(?:at|down)\\s+${NUM}\\s*(?:feet|foot|ft)?$`).exec(lc))) {
    return { action: { intent: "probe_temp", temp_f: Number(m[1]), depth_ft: Number(m[2]) } };
  }
  if ((m = /^(?:no|wait|correction|actually)[\s,]+(?:that was|it was|make that|i meant|that's)\s+(?:on\s+)?(?:the\s+)?(.+)$/.exec(lc))) {
    const line = matchLine(m[1]!, ctx, false);
    if (!line) return null;
    return "line" in line ? { action: { intent: "correct", line: line.line } } : { action: { intent: "correct", line: null }, options: line.options };
  }
  return null;
}

/** Words that begin a new command inside one breath: "Fish on port rigger, landed, coho". */
const STARTS = /^(fish on|hook ?up|hit on|got a hit|landed|in the (box|boat|net)|netted|got (it|him|her)|lost|missed|came off|shook|pulled|pull|reeled in|brought up|cleared|raise|lower|drop|move|bring|speed|\d+(\.\d+)?\s*(degrees?|°)|no[\s,]+(that was|it was)|wait|correction|actually)\b/i;

export function parseDevice(spoken: string, ctx: Ctx): Parsed {
  const text = spokenNumbers(spoken.trim());
  const whole: Parsed = { actions: [], unsure: [], rest: spoken.trim() || null };
  // A note keeps its own words, commas and all.
  const note = /^\s*(?:note|make a note|add a note)[\s:,-]+(.+)$/is.exec(text);
  if (note) return { actions: [{ intent: "note", note: note[1]!.trim() }], unsure: [], rest: null };

  // Split into pieces at commas, full stops and "and"/"then"; a piece that does not begin a command belongs to the one before.
  const pieces = text.split(/\s*(?:[,;]|\.(?!\d)|\band\b|\bthen\b)\s*/i).filter((p) => p.trim());
  const clauses: string[] = [];
  for (const p of pieces) {
    if (STARTS.test(p) || !clauses.length) clauses.push(p);
    else clauses[clauses.length - 1] += ` ${p}`;
  }
  const out: Parsed = { actions: [], unsure: [], rest: null };
  for (const c of clauses) {
    const got = clause(c, ctx);
    if (!got) return whole;
    if (got.options) out.unsure.push({ action: out.actions.length, field: "line", options: got.options });
    out.actions.push(got.action);
  }
  return out.actions.length ? out : whole;
}
