/** Waterline 2 and 3: ember, the sky colours and the glass variables in all three themes, each with its own glass and scene. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const additions = readFileSync("src/styles/waterline-additions.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = readFileSync("src/styles/globals.css", "utf8");

/** The variables one top-level rule sets, by its exact selector. */
function vars(css: string, selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  const body = css.slice(at + selector.length + 2).split("}")[0]!;
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.replace(/\s+/g, " ").trim()]));
}
const SELECTOR = { night: ':root, [data-theme="night"]', day: '[data-theme="day"]', red: '[data-theme="red"]' };
const GLASS = ["scene", "glass-panel", "glass-inner", "glass-control", "glass-edge", "glass-highlight", "glass-shadow", "glass-blur", "glass-strip", "glass-hair", "glass-track", "glass-night"];
/** What every theme falls back to with glass turned off: expressions over Waterline's own tokens. */
const FLAT = {
  scene: "var(--bg)", "glass-panel": "var(--surface-2)", "glass-inner": "var(--surface-1)", "glass-control": "var(--surface-2)", "glass-edge": "var(--border)",
  "glass-highlight": "none", "glass-shadow": "none", "glass-blur": "none", "glass-strip": "var(--surface-1)", "glass-hair": "var(--border)", "glass-track": "var(--surface-3)", "glass-night": "var(--surface-1)",
  "glass-day": "var(--surface-2)", "glass-yours": "transparent", "glass-grid": "var(--border)", "glass-dial": "var(--surface-3)", "glass-dial-edge": "var(--border-strong)",
  "glass-sheen": "none", "glass-rim-line": "transparent", "glass-rim": "none", "now-edge": "var(--lume-text)",
  "on-glass-ink-3": "var(--ink-3)", "on-glass-lume-text": "var(--lume-text)", "on-glass-sonar": "var(--sonar)", "on-glass-ember-text": "var(--ember-text)", "on-scene-ink-3": "var(--ink-3)",
  "topbar-position": "static", "topbar-gap-top": "0px", "topbar-gap-x": "0px", "topbar-radius": "0px",
  "topbar-fill": "var(--surface-1)", "topbar-side-edge": "transparent", "topbar-bottom-edge": "var(--border)", "topbar-hairline": "1px",
};
const SHEEN = (a: string, b: string) => `linear-gradient(135deg, ${a} 0%, transparent 28%, transparent 72%, ${b} 100%)`;
const SCENE = (c: string[]) => new RegExp(`^radial-gradient\\(120% 22% at 10% 0%, ${c[0]} 0%, transparent 60%\\), radial-gradient\\(90% 20% at 100% 25%, ${c[1]} 0%, transparent 60%\\), radial-gradient\\(100% 22% at 0% 55%, ${c[2]} 0%, transparent 60%\\), radial-gradient\\(90% 20% at 100% 80%, ${c[3]} 0%, transparent 60%\\), radial-gradient\\(100% 18% at 10% 100%, ${c[4]} 0%, transparent 60%\\), ${c[5]}$`);
const PILL = { "topbar-position": "sticky", "topbar-gap-top": "10px", "topbar-gap-x": "12px", "topbar-radius": "9999px", "topbar-fill": "var(--glass-control)", "topbar-side-edge": "var(--glass-edge)", "topbar-bottom-edge": "var(--glass-edge)" };

describe("ember", () => {
  it("comes from the design system's tokens, with the owner's values in every theme", () => {
    const want = {
      night: { ember: "#ff6a1a", "ember-ink": "#140600", "ember-text": "#ff7a33", "ember-edge": "#ff6a1a", "ember-soft": "#2e1406" },
      day: { ember: "#ff6a1a", "ember-ink": "#140600", "ember-text": "#b23c00", "ember-edge": "#05070a", "ember-soft": "#ffe9dc" },
      red: { ember: "#ffb3aa", "ember-ink": "#000000", "ember-text": "#ffb3aa", "ember-edge": "#ffb3aa", "ember-soft": "#2a0a08" },
    };
    for (const theme of ["night", "day", "red"] as const) expect(vars(tokens, SELECTOR[theme]), theme).toMatchObject(want[theme]);
  });
});

describe("sky colours", () => {
  it("are set in every theme: the sun and moon by value, the cloud and rain from Waterline's own tokens", () => {
    const shared = { "sky-cloud": "var(--ink-2)", "sky-cloud-fill": "var(--surface-3)", "sky-rain": "var(--sonar)" };
    expect(vars(additions, SELECTOR.night)).toMatchObject({ "sky-sun": "#ffd23f", "sky-moon": "#b8c4ff", ...shared });
    expect(vars(additions, SELECTOR.day)).toMatchObject({ "sky-sun": "#9a6700", "sky-moon": "#4552b0", ...shared });
    expect(vars(additions, SELECTOR.red)).toMatchObject({ "sky-sun": "#ffb3aa", "sky-moon": "#e05a4c", ...shared });
  });
});

describe("glass", () => {
  it("Night is as built: frosted dark glass over the graphite scene", () => {
    const night = vars(additions, SELECTOR.night);
    expect(Object.keys(night)).toEqual(expect.arrayContaining(GLASS));
    expect(night).toMatchObject({
      "glass-panel": "linear-gradient(180deg, rgb(18 24 30 / .62), rgb(10 14 18 / .55))",
      "glass-inner": "linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025))",
      "glass-control": "rgb(255 255 255 / .08)", "glass-edge": "rgb(255 255 255 / .14)",
      "glass-highlight": "inset 0 1px 0 rgb(255 255 255 / .28)", "glass-shadow": "0 10px 30px rgb(0 0 0 / .45)", "glass-blur": "blur(28px) saturate(170%)",
      "glass-strip": "rgb(255 255 255 / .035)", "glass-hair": "rgb(255 255 255 / .10)", "glass-track": "rgb(255 255 255 / .09)", "glass-night": "rgb(0 0 0 / .28)",
      "glass-day": "transparent", "glass-yours": "rgb(255 255 255 / .05)", "glass-grid": "rgb(255 255 255 / .12)", "glass-dial": "rgb(255 255 255 / .08)", "glass-dial-edge": "rgb(255 255 255 / .18)",
      "glass-sheen": SHEEN("rgb(255 255 255 / .16)", "rgb(255 255 255 / .06)"), "glass-rim-line": "transparent", "glass-rim": "none", "now-edge": "var(--lume)",
      "on-glass-ink-3": "var(--ink-3)", "on-glass-lume-text": "var(--lume-text)", "on-glass-sonar": "var(--sonar)", "on-glass-ember-text": "var(--ember-text)", "on-scene-ink-3": "var(--ink-3)", ...PILL,
    });
    expect(night.scene).toMatch(SCENE(["#1c2227", "#16201f", "#1a1e24", "#171c20", "#161d1e", "#050607"]));
  });
  it("Day is white glass over a tinted scene, with a rim, an ink edge for NOW and darker accent text on glass", () => {
    const day = vars(additions, SELECTOR.day);
    expect(day).toMatchObject({
      "glass-panel": "linear-gradient(180deg, rgb(255 255 255 / .46), rgb(255 255 255 / .24))",
      "glass-inner": "linear-gradient(180deg, rgb(255 255 255 / .48), rgb(255 255 255 / .22))",
      "glass-control": "rgb(255 255 255 / .45)", "glass-edge": "rgb(255 255 255 / .90)",
      "glass-highlight": "inset 0 1px 0 rgb(255 255 255 / .95)", "glass-shadow": "0 10px 30px rgb(15 23 32 / .16)", "glass-blur": "blur(28px) saturate(170%)",
      "glass-strip": "rgb(255 255 255 / .28)", "glass-hair": "rgb(5 7 10 / .10)", "glass-track": "rgb(5 7 10 / .08)", "glass-night": "rgb(5 7 10 / .05)",
      "glass-day": "transparent", "glass-yours": "rgb(5 7 10 / .035)", "glass-grid": "rgb(5 7 10 / .12)", "glass-dial": "rgb(5 7 10 / .06)", "glass-dial-edge": "rgb(5 7 10 / .18)",
      "glass-sheen": SHEEN("rgb(255 255 255 / .65)", "rgb(255 255 255 / .35)"),
      "glass-rim-line": "rgb(5 7 10 / .06)",
      "glass-rim": "inset 0 0 0 1px rgb(255 255 255 / .55), inset 0 12px 24px -12px rgb(255 255 255 / .9), inset 0 -10px 20px -14px rgb(15 23 32 / .10)",
      "now-edge": "var(--lume-edge)",
      "on-glass-ink-3": "#47505b", "on-glass-lume-text": "#3a5500", "on-glass-sonar": "#00566f", "on-glass-ember-text": "#963200",
      "on-scene-ink-3": "var(--ink-2)", // small grey text on the bare tinted page measured under AA in ink-3
      ...PILL,
    });
    expect(day.scene).toMatch(SCENE(["#a9c0d3", "#b5d4c3", "#c3c2dc", "#adc5d6", "#b5d4c3", "#dde4ea"]));
  });
  it("Red light is dark red glass over a black and red scene, and nothing in it is any other hue", () => {
    const red = vars(additions, SELECTOR.red);
    expect(red).toMatchObject({
      "glass-panel": "linear-gradient(180deg, rgb(34 7 6 / .62), rgb(16 3 2 / .55))",
      "glass-inner": "linear-gradient(180deg, rgb(255 122 107 / .06), rgb(255 122 107 / .02))",
      "glass-control": "rgb(255 122 107 / .08)", "glass-edge": "rgb(255 122 107 / .22)",
      "glass-highlight": "inset 0 1px 0 rgb(255 150 140 / .22)", "glass-shadow": "0 10px 30px rgb(0 0 0 / .50)", "glass-blur": "blur(28px) saturate(170%)",
      "glass-strip": "rgb(255 122 107 / .04)", "glass-hair": "rgb(255 122 107 / .16)", "glass-track": "rgb(255 122 107 / .12)", "glass-night": "rgb(0 0 0 / .45)",
      "glass-day": "transparent", "glass-yours": "rgb(255 122 107 / .05)", "glass-grid": "rgb(255 122 107 / .12)", "glass-dial": "rgb(255 122 107 / .08)", "glass-dial-edge": "rgb(255 122 107 / .18)",
      // The doc gives .14 for the sheen's bright corner. Drawn, that put small text on inner glass at 4.23:1; at .08 it measures 4.62:1.
      "glass-sheen": SHEEN("rgb(255 122 107 / .08)", "rgb(255 122 107 / .05)"), "glass-rim-line": "transparent", "glass-rim": "none", "now-edge": "var(--lume)", ...PILL,
    });
    expect(red.scene).toMatch(SCENE(["#220606", "#1c0505", "#1e0606", "#1a0404", "#1c0505", "#000000"]));
    // Every colour written in the block is black, or has more red than green and blue.
    const block = additions.slice(additions.indexOf(`${SELECTOR.red} {`)).split("}")[0]!;
    for (const m of block.matchAll(/rgb\((\d+) (\d+) (\d+)/g)) { const [r, g, b] = m.slice(1).map(Number); expect(r === 0 && g === 0 && b === 0 || (r! > g! && r! > b!), m[0]).toBe(true); }
    for (const m of block.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/g)) { const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16)); expect((r === 0 && g === 0 && b === 0) || (r! > g! && r! > b!), m[0]).toBe(true); }
  });
  it("every theme sets the same variables, so no rule can read one a theme forgot", () => {
    const names = (t: keyof typeof SELECTOR) => Object.keys(vars(additions, SELECTOR[t])).sort();
    expect(names("day")).toEqual(names("night"));
    expect(names("red")).toEqual(names("night"));
  });
  it("turns off in every theme, to that theme's flat surfaces, for reduced transparency, more contrast, and browsers with no backdrop blur", () => {
    const ALL = ':root, [data-theme="night"], [data-theme="day"], [data-theme="red"]';
    const guards = ["@media (prefers-reduced-transparency: reduce)", "@media (prefers-contrast: more)", "@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))"];
    for (const guard of guards) {
      const at = additions.indexOf(guard);
      expect(at, guard).toBeGreaterThan(additions.indexOf(`${SELECTOR.red} {`)); // after the themes, so it wins
      expect(vars(additions.slice(at), ALL), guard).toEqual(FLAT);
    }
    // Everything a theme sets for glass, the fallback sets back. (The sky colours and species squares are not glass.)
    const themed = Object.keys(vars(additions, SELECTOR.day)).filter((k) => !k.startsWith("sky-") && !k.startsWith("fish-") && !k.startsWith("temp-") && !k.startsWith("rate-") && k !== "lume-mark").sort();
    expect(Object.keys(FLAT).filter((k) => k !== "topbar-hairline").sort()).toEqual(themed);
  });
});

const TEMP = {
  night: ["#3a63d6", "#3a9cf0", "#3ad6ff", "#9a9cf5", "#c070e0", "#d63aa8", "#ff5c8a"],
  day: ["#1b3a9a", "#1f62c4", "#0a7fa3", "#5e5ccc", "#8c45b5", "#b0287c", "#8c1060"],
  red: ["#4a120e", "#6e1f18", "#8f2a22", "#b23a2f", "#d65243", "#f57565", "#ffb3aa"],
};

/** Stats' box gradient, 0%, 20%, 33% and 50%+, then the words and their shadow. Red light has no blue. */
const RATE = {
  night: ["#17306b", "#1f5bb5", "#13805a", "#1b7f2a", "#ffffff", "#00000099"],
  day: ["#1a3a80", "#2160c4", "#0f7a55", "#1a7a28", "#ffffff", "#00000080"],
  red: ["#3d0f0b", "#7f231b", "#98322a", "#b03c30", "#ffe1dc", "#00000099"],
};

/** The radar's ramp (docs/WEATHER-RADAR.md, Drawing the radar, 6): Night's viz-1 to viz-5, warn and alert, by token. */
const RADAR_RAMP = ["viz-1", "viz-2", "viz-3", "viz-4", "viz-5", "warn", "alert"];
/** The radar map's plain dark base (docs/WEATHER-RADAR.md, Drawing the radar, 3): Night's own colours, by token. */
const MAP_BASE = { "radar-map-land": "surface-1", "radar-map-water": "surface-3", "radar-map-shore": "border-strong", "radar-map-ink": "ink", "radar-map-ink-2": "ink-2", "radar-map-halo": "bg" };
const night = vars(tokens, ':root, [data-theme="night"]');
const RADAR = RADAR_RAMP.map((t) => night[t]!);

describe("where raw colours may live", () => {
  it("only the three scenes, the sun and moon, Day's four on-glass text colours and the species squares are hexes in the additions file", () => {
    const hexes = [...new Set([...additions.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase()))].sort();
    expect(hexes).toEqual([...new Set([
      "#1c2227", "#16201f", "#1a1e24", "#171c20", "#161d1e", "#050607", // the Night scene
      "#a9c0d3", "#b5d4c3", "#c3c2dc", "#adc5d6", "#dde4ea", // the Day scene
      "#220606", "#1c0505", "#1e0606", "#1a0404", "#000000", // the Red light scene
      "#ffd23f", "#b8c4ff", "#9a6700", "#4552b0", "#ffb3aa", "#e05a4c", // sun and moon
      "#47505b", "#3a5500", "#00566f", "#963200", // text on Day glass
      "#0082eb", "#ba406b", "#eb7c00", "#966a00", "#66a566", // species colours, Night (docs/SEASON-CARD.md)
      "#3659a6", "#b33366", "#db5400", "#884800", "#318e30", // species colours, Day
      ...TEMP.night, ...TEMP.day, ...TEMP.red, // the lake map's temperature ramp (docs/PORT-MAP-REPORTS.md, 3.3)
      ...RATE.night, ...RATE.day, ...RATE.red, // Stats' depth by speed gradient (docs/LOG-SCREENS.md, section 4)
      ...RADAR, // the radar's ramp, Night's own colours (docs/WEATHER-RADAR.md)
      ...Object.values(MAP_BASE).map((t) => night[t]!), // the radar map's dark base, Night's own colours
    ])].sort());
  });

  it("the radar's ramp is Night's viz-1 to viz-5, warn and alert, for the dark map in Night and Day; Red light uses its own", () => {
    // In one :root block outside the themes, so Day draws them over its dark map too; Red light maps them to its own
    // tokens in src/styles/weather.css, so its block stays all red.
    const root = vars(additions, ":root");
    expect(Object.fromEntries(Object.entries(root).filter(([k]) => k.startsWith("radar-rain-")))).toEqual(Object.fromEntries(RADAR.map((v, i) => [`radar-rain-${i + 1}`, v])));
    const weather = readFileSync("src/styles/weather.css", "utf8");
    RADAR_RAMP.forEach((t, i) => expect(weather, t).toMatch(new RegExp(`\\[data-theme="red"\\][^{]*\\{[^}]*--map-rain-${i + 1}:\\s*var\\(--${t}\\)`)));
    for (const theme of ["night", "day", "red"] as const) expect(Object.keys(vars(additions, SELECTOR[theme])).some((k) => k.startsWith("radar-")), theme).toBe(false);
  });

  it("the radar map's base is plain and dark in every theme: Night's own land, water, shore and label colours", () => {
    // Beside the radar colours in the :root block, so Day draws the map dark too; Red light maps them to its reds in
    // src/styles/weather.css, so its own block stays all red.
    const root = vars(additions, ":root");
    expect(Object.keys(root).sort()).toEqual([...RADAR.map((_, i) => `radar-rain-${i + 1}`), ...Object.keys(MAP_BASE)].sort());
    for (const [name, token] of Object.entries(MAP_BASE)) expect(root[name], name).toBe(night[token]);
    const weather = readFileSync("src/styles/weather.css", "utf8");
    for (const name of Object.keys(MAP_BASE)) expect(weather, name).toMatch(new RegExp(`\\[data-theme="red"\\][^{]*\\{[^}]*--${name.replace("radar-", "")}:\\s*var\\(--`));
  });

  it("the lake map's temperature ramp has seven steps in each theme; in Red light every step is red", () => {
    for (const theme of ["night", "day", "red"] as const) {
      expect(vars(additions, SELECTOR[theme]), theme).toMatchObject(Object.fromEntries(TEMP[theme].map((v, i) => [`temp-${i + 1}`, v])));
    }
    for (const h of TEMP.red) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); expect(r! > g! && r! > b!, h).toBe(true); }
  });
  it("the additions load after the tokens they point at", () => {
    expect(globals.indexOf('@import "./waterline-additions.css"')).toBeGreaterThan(globals.indexOf('@import "./tokens.css"'));
  });
});

describe("glass classes", () => {
  it("apply in every theme: the only glass rules that name a theme are Day's rim", () => {
    const rules = [...additions.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1]!.trim()).filter((sel) => /\.wl-glass-/.test(sel));
    expect(rules.length).toBeGreaterThanOrEqual(8);
    expect(rules.filter((sel) => /data-theme/.test(sel))).toEqual([
      '[data-theme="day"] :is(.wl-glass-panel, .wl-glass-inner, .wl-glass-control, .wl-topbar)::after',
      '[data-theme="day"] .wl-glass-panel',
      '[data-theme="day"] :is(.wl-glass-inner, .wl-glass-control)',
    ]);
  });
  it("draw the panel, the inner card and the control from the glass variables, with the sheen and the rim under the words", () => {
    const rule = (sel: string) => { const at = additions.indexOf(`${sel} {`); expect(at, sel).toBeGreaterThan(-1); return additions.slice(at).split("}")[0]!.replace(/\s+/g, " "); };
    expect(rule(":root .wl-glass-panel")).toMatch(/border-radius: 28px; background: var\(--glass-panel\); box-shadow: var\(--glass-highlight\), var\(--glass-shadow\);/);
    expect(rule(":root .wl-glass-inner")).toMatch(/border-radius: 20px; background: var\(--glass-inner\); box-shadow: var\(--glass-highlight\);/);
    expect(rule(":root .wl-hour.wl-glass-inner")).toMatch(/border-radius: 22px/);
    expect(rule(":root .wl-glass-control")).toMatch(/border-radius: 9999px; background: var\(--glass-control\);/);
    expect(rule(":root :is(.wl-glass-panel, .wl-glass-inner, .wl-glass-control)")).toMatch(/border: 1px solid var\(--glass-edge\); -webkit-backdrop-filter: var\(--glass-blur\); backdrop-filter: var\(--glass-blur\);/);
    expect(rule(":root :is(.wl-glass-panel, .wl-glass-inner, .wl-glass-control)::before")).toMatch(/z-index: -1; .*background: var\(--glass-sheen\); pointer-events: none;/);
    expect(rule('[data-theme="day"] :is(.wl-glass-panel, .wl-glass-inner, .wl-glass-control, .wl-topbar)::after')).toMatch(/z-index: -1; border-radius: inherit; box-shadow: var\(--glass-rim\); pointer-events: none;/);
  });
  it("small text on glass is ink-2, and accent words on glass read the on-glass colours", () => {
    expect(additions).toMatch(/:root :is\(\.wl-glass-panel, \.wl-glass-inner\) :is\(\.wl-label, \.wl-unit, \.wl-rank, \.text-ink-3\) \{ color: var\(--ink-2\); \}/);
    for (const [cls, v] of [[".text-sonar", "on-glass-sonar"], [".text-ember-text", "on-glass-ember-text"]] as const) expect(additions).toContain(`${cls} { color: var(--${v}); }`);
    expect(additions).toMatch(/:is\(\.text-lume-text, \.wl-btn-ghost\):not\(\.text-ink\) \{ color: var\(--on-glass-lume-text\); \}/);
  });
});

describe("Home, refined (docs/HOME-REFINE.md)", () => {
  it("the species colours are the owner's mix (16 Dec 2026): Night's set, Day's own darker steps, and Red light's ink", () => {
    const fish = { "fish-chinook": "#0082eb", "fish-coho": "#ba406b", "fish-steelhead": "#eb7c00", "fish-brown-trout": "#966a00", "fish-lake-trout": "#66a566" };
    const day = { "fish-chinook": "#3659a6", "fish-coho": "#b33366", "fish-steelhead": "#db5400", "fish-brown-trout": "#884800", "fish-lake-trout": "#318e30" };
    expect(vars(additions, SELECTOR.night)).toMatchObject(fish);
    expect(vars(additions, SELECTOR.day)).toMatchObject(day);
    expect(vars(additions, SELECTOR.red)).toMatchObject(Object.fromEntries(Object.keys(fish).map((k) => [k, "var(--ink)"])));
  });
  it("Home has three corner sizes of its own; Waterline's stay as they are elsewhere", () => {
    expect(vars(additions, ".home-top")).toEqual({ "radius-card": "16px", "radius-tile": "12px", "radius-control": "8px" });
    expect(vars(tokens, ":root")).toMatchObject({ "radius-md": "12px", "radius-lg": "20px" });
  });
});
