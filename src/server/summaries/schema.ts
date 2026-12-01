/**
 * What the model may write for a summary, and what the screens get back (docs/AI-SUMMARIES.md). The model
 * writes words only. Species, depths, lure types, counts, dates and sources in the digest are worked out in
 * code; the evidence tag on each rule chip comes from the engine.
 */
import { z } from "zod";
import { z as z4 } from "zod/v4";
import type { Tag } from "@recommender/engine";

export const briefOutput = z.object({
  headline: z.string().min(1).max(80),
  brief: z.string().min(1).max(420),
  what_changed: z.string().min(1).max(200).nullable(),
  fishing_meaning: z.object({ text: z.string().min(1).max(220), rule_codes: z.array(z.string()).min(1).max(3) }).nullable(),
  facts_used: z.array(z.string()).max(16),
});
export type BriefOutput = z.infer<typeof briefOutput>;
export const briefWire = z4.object({
  headline: z4.string(), brief: z4.string(), what_changed: z4.string().nullable(),
  fishing_meaning: z4.object({ text: z4.string(), rule_codes: z4.array(z4.string()) }).nullable(),
  facts_used: z4.array(z4.string()),
});

export const digestOutput = z.object({ digest: z.string().min(1).max(420) });
export type DigestOutput = z.infer<typeof digestOutput>;
export const digestWire = z4.object({ digest: z4.string() });

/** The brief as the screens render it, whether the model or the template wrote it. */
export interface Brief {
  id: string | null;
  source: "agent" | "template";
  headline: string;
  /** Null for the template, which is one line in the title size. */
  brief: string | null;
  what_changed: string | null;
  fishing_meaning: { text: string; rules: { code: string; tag: Tag }[] } | null;
  /** The newest reading's time; on another day, the model run's. */
  label_time: string | null;
  label_kind: "reading" | "model_run";
  /** Whole hours when the newest reading is over 6 hours old, else null. */
  old_hours: number | null;
  prompt_version: string | null;
}

/** The digest as the screens render it. `empty` when no report falls in the window: then no AI call is made. */
export interface Digest {
  id: string | null;
  source: "agent" | "template" | "empty";
  digest: string | null;
  species: string[];
  depth_ft: { min: number; max: number } | null;
  lure_types: string[];
  report_count: number;
  newest_report: string | null;
  sources: string[];
}
