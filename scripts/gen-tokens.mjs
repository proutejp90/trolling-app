// Generates src/styles/tokens.css from design-system/waterline/tokens.json, the angler screens'
// design system. Run with --check in CI to fail when the committed file is out of date.
// Meridian's tokens and classes (design-system/meridian/) are generated too, into src/styles/meridian.css, scoped to the admin shell.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "design-system/waterline/tokens.json"), "utf8"));
// The chart ramp (viz-1 to viz-5) is the app's own addition to Waterline, approved in docs/DATA-VIZ.md.
const viz = JSON.parse(readFileSync(join(root, "scripts/viz-tokens.json"), "utf8"));
// Motion (docs/MOTION-SPEC.md, section 2): durations, easings, shifts and scales, each with its reduced-motion value.
const motion = JSON.parse(readFileSync(join(root, "scripts/motion-tokens.json"), "utf8"));
const out = join(root, "src/styles/tokens.css");

const themes = tokens.color.themes.map((t) => t.id); // night first: it is the primary theme
// Night and Red light are dark faces; Day is the light one.
const SCHEME = { night: "dark", day: "light", red: "dark" };
// A colour may point at another token ("{lume}"): that becomes var(--lume), so it follows the theme.
const resolve = (v) => { const alias = /^\{([\w-]+)\}$/.exec(v); return alias ? `var(--${alias[1]})` : v; };
const valueFor = (token, theme) => resolve(typeof token.value === "string" ? token.value : (token.value[theme] ?? token.value[themes[0]]));

const block = (selector, lines) => `${selector} {\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;

let css = `/* ${tokens.name} — generated from design-system/waterline/tokens.json, scripts/viz-tokens.json and scripts/motion-tokens.json by scripts/gen-tokens.mjs. Do not edit. */\n\n`;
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
  ...motion.tokens.map((t) => `--${t.name}: ${t.value};`),
]);
// Reduced motion: the phone's setting, or the app's own switch (data-motion="reduce" on the root).
const reduced = motion.tokens.filter((t) => t.reduce !== undefined).map((t) => `--${t.name}: ${t.reduce};`);
css += "\n" + block(':root[data-motion="reduce"]', reduced);
css += `\n@media (prefers-reduced-motion: reduce) {\n${block(":root", reduced).split("\n").filter(Boolean).map((l) => `  ${l}`).join("\n")}\n}\n`;

// Waterline's component classes (.wl-*), copied from the design system's bundle so no measurement
// is retyped. The one change: the bundle loads its fonts from Google for its previews, and the app
// ships its own copies, so that import is left out.
const bundle = readFileSync(join(root, "design-system/waterline/components/bundle.css"), "utf8");
const classes = `/* ${tokens.name} components — generated from design-system/waterline/components/bundle.css by scripts/gen-tokens.mjs. Do not edit. */\n`
  + bundle.split("\n").filter((line) => !/^@import url\(["']https:\/\/fonts\.googleapis\.com/.test(line)).join("\n");
const classesOut = join(root, "src/styles/waterline.css");

// Meridian, the admin screens' design system. Its token names overlap Waterline's (surface-1, border, radius-sm),
// so nothing of it is set on :root: every token and rule is scoped to the .mr wrapper the admin shell puts around itself.
// Dark is its primary theme; data-mr-theme="light" on the wrapper switches it.
const meridian = JSON.parse(readFileSync(join(root, "design-system/meridian/tokens.json"), "utf8"));
const mrValue = (t, theme) => (typeof t.value === "string" ? t.value : t.value[theme]);
const mrThemed = (theme) => [...meridian.color.tokens, ...meridian.shadow.tokens].map((t) => `--${t.name}: ${mrValue(t, theme)};`);
let mr = `/* ${meridian.name} — generated from design-system/meridian/ by scripts/gen-tokens.mjs, scoped to .mr. Do not edit. */\n\n`;
mr += block(".mr", [
  ...mrThemed("dark"), "color-scheme: dark;",
  `--font-sans: ${meridian.type.families.sans};`, `--font-mono: ${meridian.type.families.mono};`,
  ...["spacing", "radius", "size", "zIndex"].flatMap((family) => meridian[family].tokens.map((t) => `--${t.name}: ${t.value};`)),
]) + "\n" + block('.mr[data-mr-theme="light"]', [...mrThemed("light"), "color-scheme: light;"]) + "\n";
// Its component classes (.mr-*). The bundle styles `body` and every :focus-visible for its previews; here both are kept inside .mr.
mr += readFileSync(join(root, "design-system/meridian/components/bundle.css"), "utf8").split("\n")
  .filter((line) => !/^@import url\(["']https:\/\/fonts\.googleapis\.com/.test(line))
  .map((line) => line.replace(/^body \{/, ".mr {").replace(/^:focus-visible \{/, ".mr :focus-visible {")).join("\n");
const meridianOut = join(root, "src/styles/meridian.css");

const files = [[out, css], [classesOut, classes], [meridianOut, mr]];
if (process.argv.includes("--check")) {
  const stale = files.filter(([path, text]) => { try { return readFileSync(path, "utf8") !== text; } catch { return true; } });
  if (stale.length) {
    console.error(`${stale.map(([path]) => path.replace(`${root}/`, "")).join(", ")} out of date. Run: npm run tokens`);
    process.exit(1);
  }
  console.log("tokens.css, waterline.css and meridian.css are up to date");
} else {
  for (const [path, text] of files) { writeFileSync(path, text); console.log(`wrote ${path}`); }
}
