/**
 * The nearshore marine forecast is typed in 69-column lines, which wrap badly on a phone. The
 * words are left exactly as issued; only the line breaks inside a paragraph are removed. A new
 * paragraph starts at a blank line or at a line that opens with a period (".TONIGHT...").
 */
export function marineParagraphs(text: string): string[] {
  const out: string[] = [];
  let fresh = true;
  for (const line of text.split("\n").map((l) => l.trim())) {
    if (!line) { fresh = true; continue; }
    if (fresh || line.startsWith(".")) out.push(line); else out[out.length - 1] += ` ${line}`;
    fresh = false;
  }
  return out;
}

export interface MarinePeriods {
  /** The zone's name, from the product's first line ("Pentwater to Manistee MI-"). Null when the text does not open with one. */
  zone: string | null;
  /** The opening paragraph the zone was read from, as issued. */
  lead: string[];
  /** Paragraphs the forecaster wrapped in dots, such as an advisory line. As issued. */
  headlines: string[];
  /** One per paragraph after that. The name is the text's own ".NAME..." marker; a paragraph without one has none. */
  periods: { name: string | null; text: string }[];
}

/**
 * The same words, laid out: the zone line, the headlines, and each period under the name the
 * product gives it. Only the product's own markers are read. Nothing in the text is interpreted.
 */
export function marinePeriods(text: string): MarinePeriods {
  const out: MarinePeriods = { zone: null, lead: [], headlines: [], periods: [] };
  marineParagraphs(text).forEach((p, i) => {
    const zone = i === 0 ? /^([^.][^-]*?)-(\s|$)/.exec(p) : null;
    const period = /^\.([A-Z][A-Z0-9 ]*?)\.\.\.\s*(.*)$/.exec(p);
    if (zone) { out.zone = zone[1]!.trim(); out.lead.push(p); }
    else if (/^\.\.\..*\.\.\.$/.test(p)) out.headlines.push(p);
    else if (period) out.periods.push({ name: period[1]!, text: period[2]! });
    else out.periods.push({ name: null, text: p });
  });
  return out;
}

/**
 * The office that issued an alert, from the end of the National Weather Service's own headline
 * ("... by NWS Grand Rapids MI"). The state's letters are dropped. Null when the headline does not say.
 */
export function alertOffice(headline: string): string | null {
  const m = / by (NWS [A-Za-z .'/-]+?)(?: [A-Z]{2})?\s*$/.exec(headline);
  return m ? m[1]! : null;
}
