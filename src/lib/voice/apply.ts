/**
 * What was said, applied to the trip (docs/VOICE-AND-RECAP.md, part 1). Every action runs through the same pure
 * steps as a tap and lands on the same queue, so a spoken Fish on with no signal is saved the instant it is said.
 * Nothing here touches the network, the microphone or the clock.
 */
import type { Catalog } from "../log-store";
import { addNote, addProbe, fishOn, pull, resolveHit, setLine, type EnteredBy, type LogState, type LureType, type Op, type Position, type Setup, type TripState, type VoiceOp } from "../trip";
import { catalogFor, defaultSetup, deliveryAsks, deliveryLine, tripTarget, withDelivery, withType } from "../trip-view";
import { UNDO_SECONDS } from "../trip";
import type { Parsed, RigSetting, VoiceAction, VoiceTarget } from "./types";

export interface VoiceCtx { at: string; where: Position | null; newId: () => string; catalog: Catalog | null; timeZone?: string }
export interface VoiceEntry { id: string; text: string; spoken_at: string; parser: "device" | "model" }
export interface Applied { state: LogState; said: string; status: VoiceOp["status"]; problems: string[] }

const VOICE: EnteredBy = "voice";
const SPECIES_NAME: Record<string, string> = { chinook: "chinook", coho: "coho", steelhead: "steelhead", lake_trout: "lake trout", brown_trout: "brown trout", atlantic_salmon: "Atlantic salmon", pink_salmon: "pink salmon", walleye: "walleye" };
const clock = (iso: string, timeZone?: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone } : {}) });

// ---- Lures --------------------------------------------------------------------------------------------------

const TYPE_WORDS: [RegExp, LureType][] = [
  [/\bspoons?\b/, "spoon"],
  [/\b(j ?plugs?|plugs?|flatfish|stick ?baits?|body ?baits?|crank ?baits?)\b/, "plug"],
  [/\b(flies|fly|flashers?|squids?)\b/, "flasher_fly"],
  [/\b(meat|cut bait|herring|bait head|meat rig)\b/, "meat_rig"],
];
/** On a walleye trip: a harness is a crawler harness, and a plug, stickbait or crank is a crankbait (docs/LAKES-WALLEYE-SPEC.md, 12). */
const WALLEYE_TYPE_WORDS: [RegExp, LureType][] = [
  [/\b(harness|harnesses|crawlers?)\b/, "crawler_harness"],
  [/\b(crank ?baits?|cranks?|stick ?baits?|body ?baits?|plugs?)\b/, "crankbait"],
  [/\bspoons?\b/, "spoon"],
];
const CATALOG_TYPE: Record<LureType, string> = { spoon: "spoon", plug: "plug", flasher_fly: "fly", meat_rig: "meat_rig", crankbait: "crankbait", crawler_harness: "crawler_harness" };
const IGNORE = new Set(["the", "a", "an", "with", "on", "and", "spoon", "spoons", "plug", "plugs", "fly", "flies", "flasher", "rig", "meat", "back", "feet", "ft", "setting"]);
/** Words about how a walleye line was let out, which are never part of a lure's or a finish's name. */
const WALLEYE_IGNORE = new Set([...IGNORE, "harness", "harnesses", "crawler", "crawlers", "crankbait", "crankbaits", "crank", "cranks", "ounce", "ounces", "oz", "snap", "weight", "colors", "color", "out", "board", "behind"]);
const wordsOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);

export type LureMatch = { lure_type: LureType; lure_id: string; finish_id: string | null } | { lure_type: LureType | null; lure_id: null; finish_id: null; text: string };

/**
 * A spoken lure, matched to the trip's lures first and then the catalog. A finish counts only when every word of
 * its name was said; a lure only when a distinctive word of its name was. Two equally good matches are never
 * guessed between: the words are kept instead, for the angler to fix after the trip.
 */
export function matchLure(text: string, ctx: { inWater: Setup[]; catalog: Catalog | null; lureId?: string | null; target?: VoiceTarget }): LureMatch {
  const said = wordsOf(text.replace(/-/g, " "));
  const saidSet = new Set(said);
  const walleye = ctx.target === "walleye", IGNORE_HERE = walleye ? WALLEYE_IGNORE : IGNORE;
  const type = (walleye ? WALLEYE_TYPE_WORDS : TYPE_WORDS).find(([re]) => re.test(said.join(" ")))?.[1] ?? null;
  const lures = (ctx.catalog?.lures ?? []).filter((l) => (ctx.lureId ? l.id === ctx.lureId : !type || l.lure_type === CATALOG_TYPE[type]));
  const typeOf = (catalogType: string): LureType => (catalogType === "fly" ? "flasher_fly" : (catalogType as LureType));
  type Cand = { lure_type: LureType; lure_id: string; finish_id: string | null; score: number; inWater: boolean };
  const cands: Cand[] = [];
  const water = new Set(ctx.inWater.map((s) => `${s.lure_id}|${s.finish_id}`));
  for (const l of lures) {
    const named = wordsOf(l.name).some((w) => w.length >= 4 && !IGNORE_HERE.has(w) && saidSet.has(w));
    for (const f of l.finishes) {
      const fw = wordsOf(f.name).filter((w) => !IGNORE_HERE.has(w));
      const full = fw.length > 0 && fw.every((w) => saidSet.has(w));
      if (full) cands.push({ lure_type: typeOf(l.lure_type), lure_id: l.id, finish_id: f.id, score: 2 + (named ? 1 : 0), inWater: water.has(`${l.id}|${f.id}`) });
    }
    if (named) cands.push({ lure_type: typeOf(l.lure_type), lure_id: l.id, finish_id: null, score: 1, inWater: ctx.inWater.some((s) => s.lure_id === l.id) });
  }
  const pick = (list: Cand[]) => {
    const best = Math.max(...list.map((c) => c.score));
    const top = list.filter((c) => c.score === best);
    return top.length === 1 ? top[0]! : null;
  };
  const chosen = (cands.some((c) => c.inWater) ? pick(cands.filter((c) => c.inWater)) : null) ?? (cands.length ? pick(cands) : null);
  if (chosen) return { lure_type: chosen.lure_type, lure_id: chosen.lure_id, finish_id: chosen.finish_id };
  return { lure_type: type, lure_id: null, finish_id: null, text: text.trim() };
}

const lureLabel = (setup: Setup, catalog: Catalog | null) => {
  const lure = catalog?.lures.find((l) => l.id === setup.lure_id);
  if (lure) return [lure.finishes.find((f) => f.id === setup.finish_id)?.name, lure.name].filter(Boolean).join(" ");
  return setup.lure_name_text ?? setup.lure_type;
};

// ---- Checks -------------------------------------------------------------------------------------------------

/**
 * What to ask once before saving (docs/VOICE-AND-RECAP.md, "When it is not sure"). A number the log refuses
 * outright is fatal: it is said again or tapped. A believable but surprising one, like a lure deeper than the water,
 * can be saved anyway.
 */
export function doubts(s: LogState, parsed: Parsed, target: VoiceTarget = "salmon_trout"): { message: string; fatal: boolean }[] {
  const out: { message: string; fatal: boolean }[] = [];
  const water = s.trip?.water_depth_ft ?? null;
  for (const a of parsed.actions) {
    if (a.depth_ft != null) {
      if (a.depth_ft < 0 || a.depth_ft > 400) out.push({ message: `${a.depth_ft} ft is past what the log takes (0 to 400 ft). Say it again.`, fatal: true });
      else if (water !== null && a.depth_ft > water && a.intent !== "probe_temp") out.push({ message: `${a.depth_ft} ft is deeper than the ${water} ft of water. Save it anyway?`, fatal: false });
    }
    if (a.speed_mph != null) {
      if (a.speed_mph <= 0 || a.speed_mph > 10) out.push({ message: `${a.speed_mph} mph is past what the log takes. Say it again.`, fatal: true });
      else if (a.speed_mph < 0.8 || a.speed_mph > 4.5) out.push({ message: `${a.speed_mph} mph is an unusual trolling speed. Save it anyway?`, fatal: false });
    }
    if (a.temp_f != null && (a.temp_f < 32 || a.temp_f > 85)) out.push({ message: `${a.temp_f} °F is past what the log takes (32 to 85 °F). Say it again.`, fatal: true });
    if (target === "walleye" && a.setting) {
      // What a walleye pass can hold: a weight up to 64 oz, a lead up to 1,000 ft, lead core up to 10 colors.
      const st = a.setting;
      if (st.weight_oz != null && (st.weight_oz <= 0 || st.weight_oz > 64)) out.push({ message: `${st.weight_oz} oz is past what the log takes. Say it again.`, fatal: true });
      if (st.back_ft != null && (st.back_ft < 0 || st.back_ft > 1000)) out.push({ message: `${st.back_ft} ft back is past what the log takes. Say it again.`, fatal: true });
      if (st.leadcore_colors != null && (st.leadcore_colors <= 0 || st.leadcore_colors > 10)) out.push({ message: `${st.leadcore_colors} colors is past what the log takes. Say it again.`, fatal: true });
    }
    if (a.weight_lb != null && (a.weight_lb <= 0 || a.weight_lb > 80)) out.push({ message: `${a.weight_lb} lb is past what the log takes. Say it again.`, fatal: true });
  }
  return out;
}

// ---- How a walleye line was let out ---------------------------------------------------------------------------

/**
 * What was said about getting a walleye lure down, put on the line's own delivery fields: "40 back" is the lead,
 * "two ounce snap weight" the method and its weight, "three colors" lead core. A weight said with no method keeps
 * the line's method when it takes a weight; nothing is guessed past that.
 */
export function withSaid(setup: Setup, st: RigSetting | null | undefined): Setup {
  if (!st) return setup;
  const named = st.method ?? (st.leadcore_colors != null ? "lead_core" : st.diver_setting != null ? "mini_diver" : null);
  const method = named ?? setup.delivery_method ?? (st.back_ft != null ? "flat_line" : null);
  if (!method) return setup;
  const next = withDelivery({ ...setup, delivery_method: method }, {}), asks = deliveryAsks(method);
  return {
    ...next,
    lead_ft: st.back_ft ?? next.lead_ft ?? null,
    weight_oz: asks.weight ? st.weight_oz ?? next.weight_oz ?? null : null,
    leadcore_colors: asks.colors ? st.leadcore_colors ?? next.leadcore_colors ?? null : null,
    diver_setting: asks.diver ? st.diver_setting ?? next.diver_setting ?? null : null,
  };
}

// ---- Applying -----------------------------------------------------------------------------------------------

type Made = { id: string; type: "pass" | "probe" | "note" };
const madeBy = (before: Op[], after: Op[]): Made[] => after.slice(before.length).flatMap((o) => (o.type === "pass" || o.type === "probe" || o.type === "note" ? [{ id: o.id, type: o.type }] : []));

export function applyVoice(s: LogState, e: VoiceEntry, parsed: Parsed, c: VoiceCtx, options: { replacing?: boolean } = {}): Applied {
  const t0 = s.trip;
  const correction = parsed.actions.find((a) => a.intent === "correct");
  if (correction?.line) {
    const r = correctVoice(s, correction.line, c, c.newId);
    if (r.problems.length) return { ...r, status: "saved", state: queueVoice(r.state, { ...e, parsed, status: "saved", entry_ids: [] }) };
    return r;
  }
  // A trip at a walleye port is a walleye trip: its lures, its fish and its delivery fields.
  const target = tripTarget(c.catalog, t0?.port), walleye = target === "walleye";
  const catalog = catalogFor(c.catalog, target);
  let cur = s;
  const said: string[] = [], problems: string[] = [];
  let made: Made[] = [];
  let needsFix = false, acted = false;
  const idx = (name: string | null | undefined) => (name ? cur.trip?.lines.findIndex((l) => l.name === name && !l.off) ?? -1 : -1);
  const step = (next: LogState, words: string) => { made = [...made, ...madeBy(cur.outbox, next.outbox)]; acted ||= next !== cur; cur = next; said.push(words); };

  for (const a of parsed.actions as VoiceAction[]) {
    const trip = cur.trip;
    if (!trip || trip.ended_at) { problems.push("No trip is running."); break; }
    const i = idx(a.line);
    const line = i >= 0 ? trip.lines[i]! : null;
    switch (a.intent) {
      case "fish_on":
        if (!line) { problems.push("Say which line."); break; }
        if (!line.current) { problems.push(`${line.name} isn't down.`); break; }
        step(fishOn(cur, i, c.at, c.where, VOICE), `${line.name}: fish on, ${clock(c.at, c.timeZone)}`);
        break;
      case "outcome": {
        // The fish waiting for "landed or lost": the line named, or the latest hit.
        const waiting = trip.lines.map((l, k) => ({ l, k })).filter(({ l }) => l.hit).sort((p, q) => Date.parse(q.l.hit!.at) - Date.parse(p.l.hit!.at));
        const target = line?.hit ? { l: line, k: i } : waiting[0];
        if (!target) { problems.push(a.landed ? "No fish on to land." : "No fish on to mark lost."); break; }
        const species = a.landed ? a.species ?? null : null;
        step(resolveHit(cur, target.k, a.landed ? "landed" : "lost", species, { weight_lb: a.landed ? a.weight_lb ?? null : null, entered_by: VOICE }),
          a.landed ? ["Landed", species ? SPECIES_NAME[species] ?? species : null, a.weight_lb ? `${a.weight_lb} lb` : null].filter(Boolean).join(", ") : "Lost");
        break;
      }
      case "pull_line":
        if (!line) { problems.push("Say which line."); break; }
        if (!line.current) { problems.push(`${line.name} isn't down.`); break; }
        step(pull(cur, i, c.at, VOICE), `${line.name}: pulled, no hit`);
        break;
      case "change_line": {
        if (!line) { problems.push("Say which line."); break; }
        const base = line.current ?? line.last;
        if (!base) { problems.push(`${line.name} has no lure set yet.`); break; }
        const depth = a.depth_ft ?? base.lure_depth_ft;
        if (walleye) {
          const next = withSaid({ ...base, lure_depth_ft: depth }, a.setting);
          step(setLine(cur, i, next, c.at, c.newId, c.where, VOICE), `${line.name}: ${a.depth_ft != null || !deliveryLine(next) ? `${depth} ft` : deliveryLine(next)}`);
          break;
        }
        step(setLine(cur, i, { ...base, lure_depth_ft: depth, rig_setting: a.setting ?? base.rig_setting ?? null }, c.at, c.newId, c.where, VOICE), `${line.name}: ${depth} ft`);
        break;
      }
      case "set_line": {
        if (!line) { problems.push("Say which line."); break; }
        const inWater = trip.lines.flatMap((l) => [l.current, l.last]).filter((x): x is Setup => Boolean(x));
        const m = matchLure(a.lure_text ?? "", { inWater, catalog, lureId: a.lure_id ?? null, target });
        const base = defaultSetup(line.last, trip.lines.map((l) => l.last), target);
        const type = m.lure_type ?? line.last?.lure_type ?? null;
        if (!type) { problems.push(`Couldn't tell the lure type. Set the ${line.name} by tapping.`); break; }
        // A walleye line with no depth typed yet carries 0: that is not a depth, so one has to be said.
        const depth = a.depth_ft ?? (walleye ? line.current?.lure_depth_ft || line.last?.lure_depth_ft || null : line.current?.lure_depth_ft ?? line.last?.lure_depth_ft ?? null);
        if (depth === null) { problems.push(`Say how deep the ${line.name} runs.`); break; }
        const typed = withType(base, type);
        const made: Setup = m.lure_id
          ? { ...typed, lure_id: m.lure_id, finish_id: m.finish_id, lure_name_text: null, lure_size_text: null, lure_color_text: null, lure_depth_ft: depth, rig_setting: a.setting ?? null }
          : { ...typed, lure_id: null, finish_id: null, lure_name_text: (a.lure_text ?? "").trim().slice(0, 80) || null, lure_depth_ft: depth, rig_setting: a.setting ?? null };
        // On a walleye trip what was said about the rig goes on the delivery fields, and no salmon rig setting is kept.
        // A line set for the first time by voice takes nothing about its rig from another line: only what was said.
        const own = line.last ? {} : { delivery_method: null, lead_ft: null, weight_oz: null, leadcore_colors: null, diver_model: null, diver_setting: null, board: null, board_position: null };
        const setup = walleye ? withSaid({ ...made, ...own, rig_setting: null }, a.setting) : made;
        if (!m.lure_id) needsFix = true;
        step(setLine(cur, i, setup, c.at, c.newId, c.where, VOICE), [`${line.name}: ${lureLabel(setup, catalog)}`, walleye ? deliveryLine(setup) : null, `${depth} ft`].filter(Boolean).join(", "));
        break;
      }
      case "probe_speed":
        if (a.speed_mph == null) break;
        step(addProbe(cur, { break_depth_ft: null, profile: null, speed_at_ball_mph: a.speed_mph, ball_depth_ft: null, surface_speed_mph: null }, c.at, c.newId, c.where, VOICE), `Speed at the ball ${a.speed_mph} mph`);
        break;
      case "probe_temp":
        if (a.temp_f == null || a.depth_ft == null) break;
        step(addProbe(cur, { break_depth_ft: null, profile: [{ depth_ft: a.depth_ft, temp_f: a.temp_f }], speed_at_ball_mph: null, ball_depth_ft: null, surface_speed_mph: null }, c.at, c.newId, c.where, VOICE), `${a.temp_f} °F at ${a.depth_ft} ft`);
        break;
      case "note":
        if (!a.note?.trim()) break;
        step(addNote(cur, { about: { kind: "trip", trip_id: trip.id }, body: a.note, pinned: false }, c.at, c.newId), "Note saved");
        break;
      default:
        break;
    }
  }

  let status: VoiceOp["status"] = needsFix ? "needs_fix" : "saved";
  // Nothing understood, or nothing could be done: the words are kept as a trip note, so nothing said is lost.
  if (!acted && cur.trip && !cur.trip.ended_at) {
    const kept = addNote(cur, { about: { kind: "trip", trip_id: cur.trip.id }, body: e.text, pinned: false }, c.at, c.newId);
    made = madeBy(cur.outbox, kept.outbox);
    cur = kept;
    status = "kept_as_note";
    if (!problems.length) said.push("Kept as a note");
  }
  const op: VoiceOp = { type: "voice", id: e.id, trip_id: t0?.id ?? cur.trip?.id ?? "", spoken_at: e.spoken_at, text: e.text, parsed, parser: e.parser, status, entry_ids: made.map((m) => m.id) };
  const state: LogState = {
    ...cur, outbox: [...cur.outbox, op],
    voiceLast: t0 && cur.trip ? { op, at: c.at, before: t0, after: cur.trip, actions: parsed.actions, made } as LogState["voiceLast"] : null,
  };
  void options;
  return { state, said: said.join(". "), status, problems };
}

function queueVoice(s: LogState, v: Omit<VoiceOp, "type" | "trip_id"> & { text: string }): LogState {
  return s.trip ? { ...s, outbox: [...s.outbox, { type: "voice", trip_id: s.trip.id, id: v.id, spoken_at: v.spoken_at, text: v.text, parsed: v.parsed, parser: v.parser, status: v.status, entry_ids: v.entry_ids }] } : s;
}

/** The deletes that take back what one sentence made, and the trip as it was before it. */
function takeBack(s: LogState): LogState | null {
  const v = s.voiceLast as (LogState["voiceLast"] & { made?: Made[] }) | null | undefined;
  if (!v || s.trip !== v.after) return null;
  const deletes: Op[] = (v.made ?? []).map((m) => (m.type === "pass" ? { type: "pass_delete", id: m.id } : m.type === "probe" ? { type: "probe_delete", id: m.id } : { type: "note_delete", id: m.id }));
  // A pass both hit and then landed appears twice; one delete is enough.
  const seen = new Set<string>();
  const once = deletes.filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
  return { ...s, trip: v.before as TripState, outbox: [...s.outbox, ...once, { ...v.op, status: "undone", entry_ids: [] }], voiceLast: null };
}

/**
 * Undo, within 30 seconds of saying it: everything that one sentence did is removed and the lines are back as they
 * were. Only while nothing else has changed the trip since, so it never takes back a tap.
 */
export function undoVoice(s: LogState, now: string): LogState {
  const v = s.voiceLast;
  if (!v || Date.parse(now) - Date.parse(v.at) > UNDO_SECONDS * 1000) return s;
  return takeBack(s) ?? s;
}

/** "No, that was the starboard rigger": the last thing said is taken back and applied again on that line, at the time it was first said. */
export function correctVoice(s: LogState, toLine: string, c: VoiceCtx, newId: () => string): Applied {
  const v = s.voiceLast;
  const back = v ? takeBack(s) : null;
  if (!v || !back) return { state: s, said: "", status: "saved", problems: ["Nothing to correct."] };
  // The undone copy is replaced by the corrected one: drop its "undone" entry from the queue.
  const cleared: LogState = { ...back, outbox: back.outbox.filter((o) => !(o.type === "voice" && o.id === v.op.id && o.status === "undone")) };
  const actions = (v.actions as VoiceAction[]).map((a) => (a.line ? { ...a, line: toLine } : a));
  const r = applyVoice(cleared, { id: v.op.id, text: v.op.text, spoken_at: v.op.spoken_at, parser: v.op.parser }, { actions, unsure: [], rest: null }, { ...c, at: v.at, newId });
  return { ...r, said: r.problems.length ? r.said : `Moved to ${toLine}: ${r.said.replace(`${toLine}: `, "")}` };
}

// ---- Said with no signal --------------------------------------------------------------------------------------

/**
 * A sentence said with no signal that the phone could not place. Its text is queued at once as a voice entry
 * waiting to be read, with the time and place it was said; it is parsed when the signal is back.
 */
export function holdForLater(s: LogState, p: { id: string; text: string; spoken_at: string; where: Position | null }): LogState {
  const t = s.trip;
  if (!t) return s;
  const pending = { id: p.id, trip_id: t.id, text: p.text, spoken_at: p.spoken_at, lat: p.where?.lat ?? null, lon: p.where?.lon ?? null };
  const op: VoiceOp = { type: "voice", id: p.id, trip_id: t.id, spoken_at: p.spoken_at, text: p.text, parsed: null, parser: "model", status: "pending_parse", entry_ids: [] };
  return { ...s, outbox: [...s.outbox, op], voicePending: [...(s.voicePending ?? []), pending] };
}

/**
 * A held sentence, read at last. It is applied at the time it was said, on the trip it was said on; if that trip has
 * ended or the words still could not be placed, they are kept as a note on that trip, so nothing said is lost.
 */
export function applyHeld(s: LogState, id: string, parsed: Parsed, c: Omit<VoiceCtx, "at" | "where">): Applied {
  const p = (s.voicePending ?? []).find((x) => x.id === id);
  if (!p) return { state: s, said: "", status: "saved", problems: [] };
  const rest = { ...s, voicePending: (s.voicePending ?? []).filter((x) => x.id !== id) };
  const where = p.lat !== null && p.lon !== null ? { lat: p.lat, lon: p.lon } : null;
  if (rest.trip && rest.trip.id === p.trip_id && !rest.trip.ended_at && parsed.actions.length && !parsed.unsure.length) {
    return applyVoice(rest, { id: p.id, text: p.text, spoken_at: p.spoken_at, parser: "model" }, parsed, { ...c, at: p.spoken_at, where });
  }
  const kept = addNote(rest, { about: { kind: "trip", trip_id: p.trip_id }, body: p.text, pinned: false }, p.spoken_at, c.newId);
  const note = kept.outbox.at(-1)!;
  const op: VoiceOp = { type: "voice", id: p.id, trip_id: p.trip_id, spoken_at: p.spoken_at, text: p.text, parsed, parser: "model", status: "kept_as_note", entry_ids: [note.id] };
  return { state: { ...kept, outbox: [...kept.outbox, op] }, said: "Kept as a note", status: "kept_as_note", problems: [] };
}
