// Contrast of every text and ground pair Waterline's angler screens use, in all three themes.
// WCAG AA is 4.5 for text and 3 for the edge of a control.
// Usage: node scripts/contrast.mjs   (exits 1 when a pair is under its bar)
import { readFileSync } from "node:fs";

const css = readFileSync("src/styles/tokens.css", "utf8");
// Waterline additions approved in docs/WATERLINE-2.md: the sky colours live here, pointing at Waterline's tokens where they can.
const additions = readFileSync("src/styles/waterline-additions.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const THEMES = ["night", "day", "red"];
function block(theme) {
  // Each file's first rule for a theme is the theme itself; the rules that turn glass off come after.
  const body = [css, additions].map((sheet) => sheet.slice(sheet.indexOf(`[data-theme="${theme}"]`)).split("}")[0]).join("\n");
  const raw = Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  // A token may point at another one: var(--lume).
  const value = (name) => { const v = raw[name]; const alias = /^var\(--([\w-]+)\)$/.exec(v ?? ""); return alias ? value(alias[1]) : v; };
  return Object.fromEntries(Object.keys(raw).filter((k) => k !== "color-scheme").map((k) => [k, value(k)]));
}
const lum = (hex) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? "")) throw new Error(`contrast.mjs can only measure a six-digit hex, and got ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Text on the grounds it is set on.
const text = [
  ...["bg", "surface-1", "surface-2"].flatMap((g) => ["ink", "ink-2", "ink-3"].map((t) => [t, g])),
  ["ink", "surface-3"], ["ink-2", "surface-3"], ["ink-3", "surface-3"],
  ["lume-ink", "lume"],
  ...["bg", "surface-1", "surface-2", "lume-soft"].map((g) => ["lume-text", g]),
  ["sonar", "sonar-soft"], ["warn", "warn-soft"], ["alert", "alert-soft"],
  // The advisory panel, the marine headline box and the chart's "Your time" band carry ordinary text.
  ["ink", "alert-soft"], ["ink", "warn-soft"], ["ink", "lume-soft"],
  ["sonar", "surface-2"], ["warn", "surface-2"], ["alert", "surface-2"],
  // Ember as words: "Your time" on a chart or a panel, and the Your log chip.
  ["ember-text", "bg"], ["ember-text", "surface-1"], ["ember-text", "surface-2"], ["ember-text", "ember-soft"],
];
// Edges of controls, which need 3:1 against what they sit on.
const edges = [["border-strong", "bg"], ["border-strong", "surface-2"], ["lume-edge", "bg"], ["lume-edge", "surface-2"], ["focus", "bg"], ["focus", "surface-2"]];

// The chart ramp. Marks are graphics, not text: the lightest step needs about 2:1 against the panel, bars need 3:1
// from the step they are drawn in, and each step must differ visibly from the next (1.15:1 here).
const marks = [["viz-1", "surface-2", 2], ["viz-2", "surface-2", 2.4], ["viz-3", "surface-2", 3], ["viz-4", "surface-2", 3], ["viz-5", "surface-2", 3], ["ink-3", "surface-2", 3],
  // An emphasis mark is lume with a lume-edge outline: in Day, lume itself is pale, and the edge is what is seen.
  ["lume-edge", "surface-2", 3],
  ...[1, 2, 3, 4].map((i) => [`viz-${i}`, `viz-${i + 1}`, 1.15])];
// The sky icons: graphics, 3:1 against the hour card they sit on. The cloud's body (sky-cloud-fill) is a fill
// inside its own outline, so the outline is what is checked.
// Ember marks (the dot, the 3px bar, the underline). In Day the owner's ember is 2.9:1 on a white panel and 2.6:1 on
// surface-1, under the 3:1 a graphic that carries meaning alone would need. No ember mark does: each sits beside its
// words ("Your time", "Your log"), which are ember-text and pass as text above. So the floor here is 2.5, and it is
// flagged for the owner in DECISIONS.md.
marks.push(["ember", "surface-2", 2.5], ["ember", "surface-1", 2.5]);
marks.push(["sky-sun", "surface-2", 3], ["sky-moon", "surface-2", 3], ["sky-cloud", "surface-2", 3], ["sky-rain", "surface-2", 3]);
// Words printed inside a bar: lume-ink on the step the bar uses in that theme (viz-3; viz-4 in Red light), and on lume.
const inBar = { night: [["lume-ink", "viz-3"]], day: [["lume-ink", "viz-3"]], red: [["lume-ink", "viz-4"]] };

// Text on glass (docs/WATERLINE-3.md, A5). Glass is see-through, so what text sits on depends on the scene behind it.
// The worst case is taken: the scene's darkest glow in Day, where text is dark, and its brightest at Night and in
// Red light, where text is light. The panel is blended over that at its gradient's lower stop, and inner glass and
// a glass control over the panel. The sheen and the blur are left out: both only pull the ground toward the middle.
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const over = ([r, g, b, alpha], ground) => hexOf(rgbOf(ground).map((c, i) => [r, g, b][i] * alpha + c * (1 - alpha)));
/** The last "rgb(r g b / a)" in a value: a gradient's lower stop, or a plain fill. */
const lowerStop = (value) => { const all = [...value.matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)]; const m = all[all.length - 1]; return m.slice(1).map(Number); };
function glassGrounds(theme, t) {
  const glows = [...t.scene.matchAll(/(#[0-9a-f]{6}) 0%/gi)].map((m) => m[1]);
  const byLum = [...glows].sort((p, q) => lum(p) - lum(q));
  const glow = theme === "day" ? byLum[0] : byLum[byLum.length - 1];
  const panel = over(lowerStop(t["glass-panel"]), glow);
  return { panel, inner: over(lowerStop(t["glass-inner"]), panel), control: over(lowerStop(t["glass-control"]), panel) };
}
// Every text colour set on glass. Small text is ink-2 there in every theme; ink-3's on-glass shade is checked on the panel too.
const onGlass = ["ink", "ink-2", "on-glass-lume-text", "on-glass-sonar", "on-glass-ember-text"];

let failed = 0;
for (const theme of THEMES) {
  const t = block(theme);
  // Text on the bare page: the scene's worst glow for that theme, with no glass over it.
  const glows = [...t.scene.matchAll(/(#[0-9a-f]{6})/gi)].map((m) => m[1]).sort((p, q) => lum(p) - lum(q));
  const bare = theme === "day" ? glows[0] : glows[glows.length - 1];
  for (const fg of ["ink", "ink-2", "on-scene-ink-3"]) {
    const r = ratio(t[fg], bare);
    if (r < 4.5) failed++;
    console.log(`${theme.padEnd(5)} scene ${fg.padEnd(19)} on bare    ${bare} ${r.toFixed(2)} ${r < 4.5 ? "UNDER 4.5" : ""}`);
  }
  const glass = glassGrounds(theme, t);
  for (const [ground, hex] of Object.entries(glass)) {
    for (const fg of [...onGlass, ...(ground === "panel" ? ["on-glass-ink-3"] : [])]) {
      const r = ratio(t[fg], hex);
      if (r < 4.5) failed++;
      console.log(`${theme.padEnd(5)} glass ${fg.padEnd(19)} on ${ground.padEnd(7)} ${hex} ${r.toFixed(2)} ${r < 4.5 ? "UNDER 4.5" : ""}`);
    }
  }
  // Run this today's two halves (docs/HOME-REFINE.md, 4.7): the speed range in lume text and the depth range in sonar,
  // each over its own tint on the panel. The tint's strongest stop (top left) is the worst case for these light-on-dark
  // and dark-on-light pairs alike, so it is the one measured.
  // In Day the depth half's tint is 10% (src/styles/home.css): sonar is dark there, and 20% would darken the ground too far.
  for (const [fg, tint] of [["on-glass-lume-text", "lume"], ["on-glass-sonar", "sonar"]]) {
    const strength = theme === "day" && tint === "sonar" ? 0.1 : 0.2;
    const ground = over([...rgbOf(t[tint]), strength], glass.panel);
    const r = ratio(t[fg], ground);
    if (r < 4.5) failed++;
    console.log(`${theme.padEnd(5)} half  ${fg.padEnd(19)} on ${tint}-tint ${ground} ${r.toFixed(2)} ${r < 4.5 ? "UNDER 4.5" : ""}`);
  }
  // --lume-mark (docs/HOME-POLISH.md, 3): the speed bar's fill and the dot at now on a sparkline. Lime at Night and
  // in Red light; in Day the olive of on-glass-lume-text, because lime on a light card is about 1.2:1. A graphic that
  // carries meaning needs 3:1 against what it sits on: the panel, an inner tile, and the speed half's lume tint.
  const lumeMark = theme === "day" ? t["on-glass-lume-text"] : t.lume;
  for (const [ground, hex] of [["panel", glass.panel], ["inner", glass.inner], ["lume-tint", over([...rgbOf(t.lume), 0.2], glass.panel)]]) {
    const r = ratio(lumeMark, hex);
    if (r < 3) failed++;
    console.log(`${theme.padEnd(5)} mark  ${"lume-mark".padEnd(19)} on ${ground.padEnd(9)} ${hex} ${r.toFixed(2)} ${r < 3 ? "UNDER 3" : ""}`);
  }
  for (const [fg, bg, bar] of marks) {
    const r = ratio(t[fg], t[bg]);
    if (r < bar) failed++;
    console.log(`${theme.padEnd(5)} mark ${fg.padEnd(13)} on ${bg.padEnd(10)} ${r.toFixed(2)} ${r < bar ? `UNDER ${bar}` : ""}`);
  }
  for (const [pairs, bar, kind] of [[[...text, ...inBar[theme]], 4.5, "text"], [edges, 3, "edge"]]) {
    for (const [fg, bg] of pairs) {
      const r = ratio(t[fg], t[bg]);
      if (r < bar) failed++;
      console.log(`${theme.padEnd(5)} ${kind.padEnd(4)} ${fg.padEnd(13)} on ${bg.padEnd(10)} ${r.toFixed(2)} ${r < bar ? `UNDER ${bar}` : ""}`);
    }
  }
}
process.exit(failed ? 1 : 0);
