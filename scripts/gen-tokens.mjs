// Generates src/styles/tokens.css from design-system/waterline/tokens.json, the angler screens'
// design system. Run with --check in CI to fail when the committed file is out of date.
// Meridian's tokens (design-system/meridian/) are for the admin screens and are not generated here yet.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "design-system/waterline/tokens.json"), "utf8"));
const out = join(root, "src/styles/tokens.css");

const themes = tokens.color.themes.map((t) => t.id); // night first: it is the primary theme
// Night and Red light are dark faces; Day is the light one.
const SCHEME = { night: "dark", day: "light", red: "dark" };
// A colour may point at another token ("{lume}"): that becomes var(--lume), so it follows the theme.
const resolve = (v) => { const alias = /^\{([\w-]+)\}$/.exec(v); return alias ? `var(--${alias[1]})` : v; };
const valueFor = (token, theme) => resolve(typeof token.value === "string" ? token.value : (token.value[theme] ?? token.value[themes[0]]));

const block = (selector, lines) => `${selector} {\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;

let css = `/* ${tokens.name} — generated from design-system/waterline/tokens.json by scripts/gen-tokens.mjs. Do not edit. */\n\n`;
for (const [i, theme] of themes.entries()) {
  const selector = i === 0 ? `:root, [data-theme="${theme}"]` : `[data-theme="${theme}"]`;
  css += block(selector, [
    ...tokens.color.tokens.map((t) => `--${t.name}: ${valueFor(t, theme)};`),
    `color-scheme: ${SCHEME[theme] ?? "dark"};`,
  ]) + "\n";
}

css += block(":root", [
  `--font-data: ${tokens.type.families.data};`,
  `--font-ui: ${tokens.type.families.ui};`,
  ...["spacing", "radius", "size", "stroke"].flatMap((family) => tokens[family].tokens.map((t) => `--${t.name}: ${t.value};`)),
]);

if (process.argv.includes("--check")) {
  if (readFileSync(out, "utf8") !== css) {
    console.error("src/styles/tokens.css is out of date. Run: npm run tokens");
    process.exit(1);
  }
  console.log("tokens.css is up to date");
} else {
  writeFileSync(out, css);
  console.log(`wrote ${out}`);
}
