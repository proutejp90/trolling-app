/**
 * Loads an approved catalog file. Usage:
 *
 *   npm run db:seed:catalog -- [file]            check the file and print what it would do; writes nothing
 *   npm run db:seed:catalog -- [file] --apply    write the catalog, then fetch and store its photos
 *
 * The file defaults to seed/catalog/catalog.json. Writing needs DATABASE_URL. Photos also need
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; without them the catalog loads and the
 * photos wait for the next run.
 */
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import pg from "pg";
import { fetchBytes, putBytes } from "../src/server/fetcher";
import { applyCatalog, MAX_PHOTO_BYTES, PhotoStoreError, planCatalog, seedPhotos, storageAuth, storageKeyProblem } from "../src/server/jobs/catalog-seed";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const path = resolve(args.find((a) => !a.startsWith("--")) ?? "seed/catalog/catalog.json");
if (!existsSync(path)) {
  console.error(`There is no catalog file at ${path}. Copy seed/catalog/example.catalog.json, fill it in, and see seed/catalog/README.md.`);
  process.exit(1);
}
let raw: unknown;
try { raw = JSON.parse(readFileSync(path, "utf8")); } catch (err) {
  console.error(`${path} is not valid JSON: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
const plan = planCatalog(raw);
if (plan.problems.length) {
  console.error(`${plan.problems.length} problem${plan.problems.length === 1 ? "" : "s"} in ${path}. Nothing was written.`);
  for (const p of plan.problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`${path}`);
console.log(plan.approved ? `Approved by ${plan.approved.by} on ${plan.approved.on}.` : "Not approved yet.");
for (const [k, n] of Object.entries(plan.counts)) console.log(`  ${k}: ${n}`);
const review = plan.colorways.filter((c) => c.parse_status === "needs_review");
if (review.length) {
  console.log(`${review.length} color name${review.length === 1 ? "" : "s"} the reader could not place. They load, but are not recommended on color until reviewed:`);
  for (const c of review) console.log(`  - ${c.maker}, ${c.model}, ${c.maker_color_name}`);
}
if (plan.unverified.length) {
  console.log(`Marked unverified in the file (${plan.unverified.length}):`);
  for (const u of plan.unverified) console.log(`  - ${u}`);
}
const bigger = plan.photos.filter((p) => p.larger_url).length;
if (bigger) console.log(`${bigger} photo${bigger === 1 ? " has" : "s have"} a larger copy to try first; the link as given is used if it does not load.`);
const links = plan.photos.filter((p) => p.url);
if (links.length) {
  console.log(`Photo links that would be fetched, once each (${links.length}):`);
  for (const p of links) console.log(`  - ${p.url}  [${p.rights_status}]`);
}
if (!apply) { console.log("Checked only. Nothing was written. Add --apply to load it."); process.exit(0); }
if (!plan.approved) { console.error("The file is not approved. Fill in \"approved\" with who and when; nothing was written."); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set; nothing was written."); process.exit(1); }

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("begin");
  const { added } = await applyCatalog(db, plan).catch(async (err) => { await db.query("rollback"); throw err; });
  await db.query("commit");
  console.log("Added:", Object.entries(added).filter(([k]) => k !== "photos").map(([k, n]) => `${k} ${n}`).join(", "));

  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, ""), key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!plan.photos.length) console.log("The file lists no photos.");
  else if (!base || !key) console.log(`Photos not stored: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed. ${plan.photos.length} wait for the next run.`);
  else if (storageKeyProblem(key)) { console.error(`Photos not stored. ${storageKeyProblem(key)} No photo was fetched; ${plan.photos.length} wait for the next run.`); process.exitCode = 1; }
  else {
    const out = await seedPhotos(db, plan, {
      store: {
        put: async (to, bytes, contentType) => {
          const res = await putBytes(`${base}/storage/v1/object/lure-photos/${to.split("/").map(encodeURIComponent).join("/")}`, bytes, { contentType, bearer: storageAuth(key).bearer, headers: { apikey: key, "x-upsert": "true", "cache-control": "max-age=31536000" } });
          // Storage's own words say why: a wrong key, a missing bucket, a file type it will not take. They carry no secret.
          if (res.status >= 300) throw new PhotoStoreError(`storage answered ${res.status}: ${res.body.replace(/\s+/g, " ").slice(0, 300)}`);
        },
      },
      download: async (url, k) => {
        const res = await fetchBytes(url, { key: k, maxBytes: MAX_PHOTO_BYTES });
        if (res.status !== 200) throw new Error(`the link answered ${res.status}`);
        if (!res.contentType.startsWith("image/")) throw new Error("the link did not give a picture");
        return res.bytes;
      },
      readFile: async (file) => new Uint8Array(await readFile(join(dirname(path), file))),
    });
    console.log(`Photos: ${out.stored} stored (${out.larger} from the larger copy), ${out.already} already on file, ${out.failed.length} failed.`);
    for (const f of out.failed) console.log(`  - ${f.photo}: ${f.why}`);
    if (out.not_tried) console.log(`Stopped there: storage refused, so ${out.not_tried} more were not tried. Nothing is lost; run it again once storage is fixed.`);
    if (out.failed.length) process.exitCode = 1;
  }
} finally {
  await db.end();
}
