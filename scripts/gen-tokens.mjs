// Generates src/styles/tokens.css from design-system/waterline/tokens.json, the angler screens'
// design system. Run with --check in CI to fail when the committed file is out of date.
// Meridian's tokens (design-system/meridian/) are for the admin screens and are not generated here yet.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "design-system/waterline/tokens.json"), "utf8"));
// The chart ramp (viz-1 to viz-5) is the app's own addition to Waterline, approved in docs/DATA-VIZ.md.
const viz = JSON.parse(readFileSync(join(root, "scripts/viz-tokens.json"), "utf8"));
const out = join(root, "src/styles/tokens.css");

const themes = tokens.color.themes.map((t) => t.id); // night first: it is the primary theme
// Night and Red light are dark faces; Day is the light one.
const SCHEME = { night: "dark", day: "light", red: "dark" };
// A colour may point at another token ("{lume}"): that becomes var(--lume), so it follows the theme.
const resolve = (v) => { const alias = /^\{([\w-]+)\}$/.exec(v); return alias ? `var(--${alias[1]})` : v; };
const valueFor = (token, theme) => resolve(typeof token.value === "string" ? token.value : (token.value[theme] ?? token.value[themes[0]]));

const block = (selector, lines) => `${selector} {\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;

let css = `/* ${tokens.name} — generated from design-system/waterline/tokens.json and scripts/viz-tokens.json by scripts/gen-tokens.mjs. Do not edit. */\n\n`;
for (const [i, theme] of themes.entries()) {
  const selector = i === 0 ? `:root, [data-theme="${theme}"]` : `[data-theme="${theme}"]`;
  css += block(selector, [
    ...tokens.color.tokens.map((t) => `--${t.name}: ${valueFor(t, theme)};`),
    // Charts: a sequential ramp for magnitude, least to most. Small samples are hatched: a 6px 45° stripe of the mark's colour and surface-2.
    ...viz.tokens.map((t) => `--${t.name}: ${valueFor(t, theme)};`),
    `color-scheme: ${SCHEME[theme] ?? "dark"};`,
  ]) + "\n";
}

css += block(":root", [
  `--font-data: ${tokens.type.families.data};`,
  `--font-ui: ${tokens.type.families.ui};`,
  ...["spacing", "radius", "size", "stroke"].flatMap((family) => tokens[family].tokens.map((t) => `--${t.name}: ${t.value};`)),
]);

// Waterline's component classes (.wl-*), copied from the design system's bundle so no measurement
// is retyped. The one change: the bundle loads its fonts from Google for its previews, and the app
// ships its own copies, so that import is left out.
const bundle = readFileSync(join(root, "design-system/waterline/components/bundle.css"), "utf8");
const classes = `/* ${tokens.name} components — generated from design-system/waterline/components/bundle.css by scripts/gen-tokens.mjs. Do not edit. */\n`
  + bundle.split("\n").filter((line) => !/^@import url\(["']https:\/\/fonts\.googleapis\.com/.test(line)).join("\n");
const classesOut = join(root, "src/styles/waterline.css");

const files = [[out, css], [classesOut, classes]];
if (process.argv.includes("--check")) {
  const stale = files.filter(([path, text]) => { try { return readFileSync(path, "utf8") !== text; } catch { return true; } });
  if (stale.length) {
    console.error(`${stale.map(([path]) => path.replace(`${root}/`, "")).join(", ")} out of date. Run: npm run tokens`);
    process.exit(1);
  }
  console.log("tokens.css and waterline.css are up to date");
} else {
  for (const [path, text] of files) { writeFileSync(path, text); console.log(`wrote ${path}`); }
}
