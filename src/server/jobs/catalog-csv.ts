/**
 * Adds lures from the owner's CSV files to the catalog file (docs/TROUT-CATALOG.md). Pure: it
 * reads the catalog file and two sets of rows, and returns the new file and what it did.
 *
 * - A models file names each lure's maker, model, lure type, body style and sizes.
 * - A colorways file names each colour, its photo link and where it was checked.
 * - A model the colorways file gives no colour is left out, and so is a lure type the catalog does not hold.
 * - A retailer's "Exclusive Color - " in front of a name is not the maker's: it is taken off and the
 *   colour is marked exclusive to that retailer.
 * - A maker or model already in the file is added to, never duplicated.
 * - A model row with no size label adds the model with no size (some flies and meat rigs list none).
 * - A shop's small swatch on its image server keeps a link to the same picture at full size.
 * - With a target of walleye, every model added is marked for walleye (docs/LAKES-WALLEYE-SPEC.md, section 5), and a
 *   crankbait's deepest dive is the deepest its rows' notes state ("Trolls to 27 ft", "Runs 7 to 16 ft").
 */
import { makerName, parseCsv } from "./base-colors";
export { makerName };

const LURE_TYPES = ["spoon", "plug", "attractor", "fly", "meat_rig", "crankbait", "crawler_harness"];
/** Shops whose pages and photos the files cite, by their web address. */
const RETAILERS: Record<string, string> = { "fishusa.com": "FishUSA", "discounttackle.com": "Discount Tackle", "cabelas.ca": "Cabela's", "sportsmans.com": "Sportsman's Warehouse", "walmart.com": "Walmart", "dickssportinggoods.com": "Dick's Sporting Goods" };

export function retailerOf(url: string): string | null {
  try { const host = new URL(url).hostname.replace(/^www\./, ""); return RETAILERS[host] ?? null; } catch { return null; }
}

interface FileColorway { name: string; [k: string]: unknown }
interface FileModel { name: string; lure_type: string; sizes?: { label: string; [k: string]: unknown }[]; colorways?: FileColorway[]; [k: string]: unknown }
interface FileMaker { name: string; models: FileModel[]; [k: string]: unknown }
interface CatalogFile { makers: FileMaker[]; [k: string]: unknown }

export interface CsvMerge { file: CatalogFile; problems: string[]; notes: string[]; counts: { makers: number; models: number; sizes: number; colorways: number; photos: number } }

/** FishUSA's image server serves each picture at several widths from one address; the 400px swatch has a 1280px twin. */
export function fullSize(url: string): string | null {
  return /^https:\/\/cdn11\.bigcommerce\.com\/.*\/stencil\/400w\//.test(url) ? url.replace("/stencil/400w/", "/stencil/1280w/") : null;
}

const num = (v: string | undefined) => { const n = Number(v); return v && Number.isFinite(n) && n > 0 ? n : undefined; };
const compact = (s: string) => s.replace(/[^a-z0-9]/gi, "").toUpperCase();

/** The deepest a row's note says the lure goes: "Trolls to 27 ft", "Runs 7 to 16 ft", "Swims 9 to 11 ft". Null when the note states none. */
export function diveFtInNote(note: string | undefined): number | null {
  const m = /\b(?:trolls|runs|swims|dives)\s+(?:to\s+)?(?:(\d+(?:\.\d+)?)\s+to\s+)?(\d+(?:\.\d+)?)\s*ft\b/i.exec(note ?? "");
  return m ? Number(m[2]) : null;
}

export function mergeCatalogCsv(input: CatalogFile, modelsCsv: string, colorsCsv: string, checkedOn: string, opts: { target?: "salmon_trout" | "walleye" } = {}): CsvMerge {
  const file: CatalogFile = JSON.parse(JSON.stringify(input));
  const problems: string[] = [], notes: string[] = [];
  const counts = { makers: 0, models: 0, sizes: 0, colorways: 0, photos: 0 };
  const models = parseCsv(modelsCsv), colors = parseCsv(colorsCsv);
  const key = (maker: string, model: string) => `${maker}\n${model}`;
  const colorsFor = new Map<string, Record<string, string>[]>();
  for (const c of colors) colorsFor.set(key(c.maker!, c.model!), [...(colorsFor.get(key(c.maker!, c.model!)) ?? []), c]);
  for (const k of colorsFor.keys()) if (!models.some((m) => key(m.maker!, m.model!) === k)) problems.push(`${k.replace("\n", " ")} has colours but no row in the models file.`);

  const grouped = new Map<string, Record<string, string>[]>();
  for (const m of models) grouped.set(key(m.maker!, m.model!), [...(grouped.get(key(m.maker!, m.model!)) ?? []), m]);
  for (const [k, rows] of grouped) {
    const first = rows[0]!, where = k.replace("\n", " ");
    if (!LURE_TYPES.includes(first.lure_type!)) { notes.push(`${where} is left out: its lure type, ${first.lure_type || "none"}, is not one the catalog holds.`); continue; }
    const theirs = colorsFor.get(k) ?? [];
    if (!theirs.length) { notes.push(`${where} is left out: the colorways file gives it no colour.`); continue; }

    let maker = file.makers.find((x) => x.name.toLowerCase() === first.maker!.toLowerCase());
    if (!maker) { maker = { name: first.maker!, models: [] }; file.makers.push(maker); counts.makers++; }
    let model = maker.models.find((x) => x.name.toLowerCase() === first.model!.toLowerCase());
    if (!model) {
      model = {
        name: first.model!, lure_type: first.lure_type!,
        ...(first.lure_type === "attractor" && (first.body_style === "dodger" || first.body_style === "flasher") ? { attractor_kind: first.body_style } : {}),
        ...(first.body_style ? { body_style: first.body_style } : {}),
        ...(first.source_url ? { source_url: first.source_url } : {}),
        ...(opts.target === "walleye" ? { target: "walleye" } : {}),
        sizes: [], colorways: [],
      };
      const deepest = first.lure_type === "crankbait" ? Math.max(0, ...rows.map((r) => diveFtInNote(r.notes) ?? 0)) : 0;
      if (deepest) model.max_dive_ft = deepest;
      maker.models.push(model); counts.models++;
    }
    model.sizes ??= []; model.colorways ??= [];
    for (const r of rows) {
      if (!r.size_label?.trim()) continue;
      if (model.sizes.some((s) => s.label.toLowerCase() === r.size_label!.toLowerCase())) continue;
      // Retailers disagree on some of these, so none is marked as confirmed.
      model.sizes.push({ label: r.size_label!, ...(num(r.length_in) ? { length_in: num(r.length_in) } : {}), ...(num(r.weight_oz) ? { weight_oz: num(r.weight_oz) } : {}), verified: false });
      counts.sizes++;
    }
    if (model.sizes.length > 1) model.colors_in_every_size_verified = false;

    for (const c of theirs) {
      const { name, exclusive } = makerName(c.maker_color_name!);
      if (model.colorways.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
      const shop = retailerOf(c.source_url ?? "") ?? retailerOf(c.photo_url ?? "");
      const colorway: FileColorway = { name };
      if (exclusive) { colorway.edition = "exclusive"; if (shop) colorway.exclusive_to = shop; }
      if (c.source_url) colorway.source_url = c.source_url;
      colorway.checked_on = checkedOn;
      const code = c.retailer_item_or_maker_code?.trim();
      if (code) {
        // A maker's part number names its size: J11-B is the J-11.
        const size = model.sizes.length === 1 ? model.sizes[0] : model.sizes.find((s) => compact(code).startsWith(compact(s.label)));
        if (size) colorway.part_numbers = { [size.label]: code };
        else notes.push(`${where}, ${name}: part number ${code} matches none of its sizes, so it is not kept.`);
      }
      if (c.photo_url) {
        const credit = retailerOf(c.photo_url) ?? shop;
        if (c.photo_source_type === "retailer" && !credit) { problems.push(`${where}, ${name}: a retailer's photo needs the retailer named, and its link names none the importer knows.`); continue; }
        const larger = fullSize(c.photo_url);
        colorway.photo = { url: c.photo_url, ...(larger ? { larger_url: larger } : {}), source_type: c.photo_source_type || "retailer", ...(credit ? { credit } : {}) };
        counts.photos++;
      }
      model.colorways.push(colorway); counts.colorways++;
    }
  }
  return { file: problems.length ? input : file, problems, notes, counts };
}
