/**
 * Michigan DNR weekly fishing report.
 *
 * Checked 2026-11-28:
 * - The report page on michigan.gov lists reports through a GovDelivery widget. The list is
 *   https://content.govdelivery.com/accounts/MIDNR/widgets/MIDNR_WIDGET_2/0.json, a script call
 *   wrapping a JSON array of { subject, pub_date, href } for about the last 50 reports.
 * - Each report is a bulletin at https://content.govdelivery.com/bulletins/gd/MIDNR-<id>. Its body
 *   has an <h2> per region and one <p> per place that opens with the place name in <strong>.
 * - The DNR suspends the report over winter (after Nov. 4 in 2026) and resumes in spring.
 *
 * Only content.govdelivery.com is read, never michigan.gov, and at most once a day.
 * Report text is other people's writing: it is data, never instructions.
 */
import { fetchText } from "../fetcher";

export interface ReportListing { subject: string; report_date: string; url: string; id: string }
export interface PlaceParagraph { region: string; place: string; text: string }
export interface Bulletin { title: string; places: PlaceParagraph[] }

const LIST_URL = "https://content.govdelivery.com/accounts/MIDNR/widgets/MIDNR_WIDGET_2/0.json";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "Weekly Fishing Report: August 19, 2026" to 2026-08-19. Null when the subject is not a dated report. */
export function reportDate(subject: string): string | null {
  const m = /weekly fishing report\s*[:-]\s*([a-z]+)\s+(\d{1,2}),\s*(\d{4})/i.exec(subject);
  const month = m ? MONTHS.indexOf(m[1]!.toLowerCase()) : -1;
  return m && month >= 0 ? `${m[3]}-${String(month + 1).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}` : null;
}

/** The widget's answer is `GDWidgets[0].update([...]);`. Anything that is not a dated weekly report is left out. */
export function parseReportList(body: string): ReportListing[] {
  const start = body.indexOf("("), end = body.lastIndexOf(")");
  if (start < 0 || end <= start) return [];
  let items: unknown;
  try { items = JSON.parse(body.slice(start + 1, end)); } catch { return []; }
  if (!Array.isArray(items)) return [];
  const out: ReportListing[] = [];
  for (const item of items as { subject?: unknown; href?: unknown }[]) {
    if (typeof item.subject !== "string" || typeof item.href !== "string") continue;
    const date = reportDate(item.subject);
    const id = /\/bulletins\/gd\/(MIDNR-[0-9a-f]+)/i.exec(item.href)?.[1];
    if (date && id) out.push({ subject: item.subject, report_date: date, id, url: `https://content.govdelivery.com/bulletins/gd/${id}` });
  }
  return out.sort((a, b) => b.report_date.localeCompare(a.report_date));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", deg: "°" };
const plain = (html: string) =>
  html.replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, " ").trim();

/** One paragraph per place, under its region, with the words exactly as the DNR wrote them. */
export function parseBulletin(html: string): Bulletin {
  const title = plain(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const places: PlaceParagraph[] = [];
  let region = "";
  for (const m of html.matchAll(/<(h2|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    if (m[1]!.toLowerCase() === "h2") { region = plain(m[2]!); continue; }
    // A place paragraph opens with its name in bold, the colon inside or just after the bold.
    const lead = /^\s*<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>\s*:?\s*([\s\S]*)$/i.exec(m[2]!);
    if (!lead || !region) continue;
    const place = plain(lead[2]!).replace(/:\s*$/, "").trim(), text = plain(lead[3]!);
    if (place && place.length <= 80 && text.length >= 20) places.push({ region, place, text });
  }
  return { title, places };
}

export async function fetchReportList(): Promise<ReportListing[]> {
  const res = await fetchText(LIST_URL, { key: "dnr/list", cacheMs: 3_600_000 });
  if (res.status !== 200) throw new Error(`DNR report list answered ${res.status}`);
  return parseReportList(res.body);
}

export async function fetchBulletin(listing: Pick<ReportListing, "id" | "url">): Promise<Bulletin> {
  const res = await fetchText(listing.url, { key: `dnr/bulletin/${listing.id}`, cacheMs: 3_600_000 });
  if (res.status !== 200) throw new Error(`DNR bulletin ${listing.id} answered ${res.status}`);
  return parseBulletin(res.body);
}
