/**
 * "Look at the lake" (docs/PORT-CAMERAS.md): the port's cameras as the card shows them. Pure, shared by the card,
 * the server and admin. A camera is embedded only in YouTube's own player or as NOAA's own still; anything else
 * is a link to the operator's page, and never a stream taken out of someone else's page.
 */
export type EmbedKind = "youtube" | "noaa_still" | "link";
export const EMBED_KINDS: EmbedKind[] = ["youtube", "noaa_still", "link"];
export type OperatorType = "federal" | "local" | "commercial";

export interface Webcam {
  id: string; port: string; name: string; operator: string; operator_type: OperatorType; view: string;
  /** The operator's own page. */
  url: string;
  embed_kind: EmbedKind;
  /** A YouTube channel or video id, or the full address of NOAA's latest still image, copied from NOAA's page. */
  embed_ref: string | null;
  permission_note: string | null; checked_at: string | null; active: boolean; sort: number; failed_checks: number;
}

/** At most this many cameras a port. */
export const MAX_PER_PORT = 3;
const KIND_ORDER: Record<EmbedKind, number> = { noaa_still: 0, youtube: 1, link: 2 };

/** The entries the card shows: active only, an embedded kind with nothing to embed shown as its link, stills first, then streams, then links. */
export function cardEntries(cams: Webcam[]): Webcam[] {
  return cams
    .filter((c) => c.active)
    .map((c) => (c.embed_kind !== "link" && !c.embed_ref ? { ...c, embed_kind: "link" as const } : c))
    .sort((a, b) => KIND_ORDER[a.embed_kind] - KIND_ORDER[b.embed_kind] || a.sort - b.sort || a.name.localeCompare(b.name))
    .slice(0, MAX_PER_PORT);
}

export interface WebcamDraft { name: string; operator: string; url: string; embed_kind: string; embed_ref?: string | null; permission_note?: string | null }

/** What is wrong with a camera's entry, in words, before admin saves it. Empty when it can be saved. */
export function checkWebcam(c: WebcamDraft): string[] {
  const problems: string[] = [];
  if (!c.name.trim()) problems.push("Give the camera a name.");
  if (!c.operator.trim()) problems.push("Name who runs the camera.");
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(c.url.trim())) problems.push("The camera's page must start with https://.");
  if (!EMBED_KINDS.includes(c.embed_kind as EmbedKind)) problems.push("Pick how the camera shows: YouTube, NOAA still or link.");
  else if (c.embed_kind !== "link") {
    if (!c.embed_ref?.trim()) problems.push(c.embed_kind === "youtube" ? "Give the YouTube channel or video id." : "Paste the address of NOAA's latest image, copied from NOAA's page.");
    else if (c.embed_kind === "noaa_still" && !/^https:\/\/[^\s/]*noaa\.gov\//.test(c.embed_ref.trim())) problems.push("A NOAA still must come from a noaa.gov address.");
    if (c.embed_kind === "youtube" && !c.permission_note?.trim()) problems.push("An embedded camera needs the operator's written permission noted (DECISIONS.md).");
  }
  return problems;
}
