// Fails on hex colors and default Tailwind palette classes in component code, and on motion written outside the
// tokens (docs/MOTION-SPEC.md, section 8): transition-all, arbitrary or numeric durations and easings, raw ms values,
// cubic-bezier( and the bounce, ping and spin animations.
// Colors come from Waterline's tokens only (design-system/waterline); src/styles/tokens.css
// is the one generated file allowed to hold raw values.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const ALLOW = new Set([
  "src/styles/tokens.css", "src/styles/waterline.css", "src/styles/meridian.css", // generated from design-system/
  // Waterline additions the owner approved in docs/WATERLINE-2.md before they reached the design system artifact:
  // the sun and moon colours and the six colours of the Night scene. tests/waterline-additions.test.ts names every hex allowed in it.
  "src/styles/waterline-additions.css",
]);
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
// Waterline's own sky tokens (text-sky-sun, fill-sky-rain) are not Tailwind's sky palette, so those four names are let through.
const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|placeholder|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?!-(?:sun|moon|cloud|rain)\b)(?:-\d{2,3})?\b/g;

// Motion. Durations and curves live in tokens.css (from scripts/motion-tokens.json) and tailwind.config.js only.
const MOTION_ALLOW = new Set(["src/styles/tokens.css", "src/styles/waterline.css", "src/styles/meridian.css"]);
// Spinners and pings are allowed only in the skeleton (the loading indicator); the app has no other loading indicator.
const LOOP_ALLOW = new Set(["src/components/ui/motion/skeleton.tsx"]);
const MOTION = [
  [/\btransition-all\b|transition:\s*all\b/g, "transition-all (name the properties that move)"],
  [/\bduration-(?:\[[^\]]*\]|\d+)/g, "a duration outside the tokens (use duration-fast, -base, -slow or -max)"],
  [/\bease-\[[^\]]*\]|\bease-(?:linear|in|in-out)\b/g, "an easing outside the tokens (use ease-standard, -enter or -exit)"],
  [/(?<![\w-])(?!0ms)\d+(?:\.\d+)?ms\b/g, "a raw ms value (use a --motion-* token)"],
  [/(?:transition|animation)[\w-]*\s*:[^;]*?(?<![\w-])(?!0s\b)\d*\.?\d+s\b/g, "a raw duration in seconds (use a --motion-* token)"],
  [/cubic-bezier\(/g, "cubic-bezier( outside the tokens (use --ease-standard, -enter or -exit)"],
];
const LOOPS = /\banimate-(?:bounce|ping|spin)\b/g;
/** The text with its comments blanked, line breaks kept, so a comment can say "300ms" without failing. */
const uncomment = (text, css) => text.replace(css ? /\/\*[\s\S]*?\*\//g : /\/\*[\s\S]*?\*\/|(?<![:"'`\w])\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, " "));

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(tsx?|css)$/.test(name)) yield path;
  }
}

const problems = [];
for (const file of walk(join(root, "src"))) {
  const rel = relative(root, file);
  if (!MOTION_ALLOW.has(rel)) {
    uncomment(readFileSync(file, "utf8"), rel.endsWith(".css")).split("\n").forEach((line, i) => {
      for (const [re, what] of MOTION) for (const m of line.matchAll(re)) problems.push(`${rel}:${i + 1} ${what}: ${m[0].slice(0, 40)}`);
      if (!LOOP_ALLOW.has(rel)) for (const m of line.matchAll(LOOPS)) problems.push(`${rel}:${i + 1} ${m[0]} outside the skeleton`);
    });
  }
  if (ALLOW.has(rel)) continue;
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    for (const [re, what] of [[HEX, "hex color"], [PALETTE, "default Tailwind palette class"]]) {
      for (const m of line.matchAll(re)) problems.push(`${rel}:${i + 1} ${what}: ${m[0]}`);
    }
  });
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} design-system violation(s). Use Waterline's tokens (design-system/waterline/tokens.json) and the motion tokens (scripts/motion-tokens.json).`);
  process.exit(1);
}
console.log("design lint passed");
