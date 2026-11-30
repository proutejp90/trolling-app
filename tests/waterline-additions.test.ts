/** Waterline 2, Part A: ember, the sky colours and the glass variables exist in all three themes, and glass is Night only. */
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
const FLAT = {
  scene: "var(--bg)", "glass-panel": "var(--surface-2)", "glass-inner": "var(--surface-1)", "glass-control": "var(--surface-2)", "glass-edge": "var(--border)",
  "glass-highlight": "none", "glass-shadow": "none", "glass-blur": "none", "glass-strip": "var(--surface-1)", "glass-hair": "var(--border)", "glass-track": "var(--surface-3)", "glass-night": "var(--surface-1)",
};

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
  it("is frosted at Night, with every variable the spec lists", () => {
    const night = vars(additions, SELECTOR.night);
    expect(Object.keys(night)).toEqual(expect.arrayContaining(GLASS));
    expect(night).toMatchObject({
      "glass-panel": "linear-gradient(180deg, rgb(18 24 30 / .62), rgb(10 14 18 / .55))",
      "glass-inner": "linear-gradient(180deg, rgb(255 255 255 / .07), rgb(255 255 255 / .025))",
      "glass-control": "rgb(255 255 255 / .08)", "glass-edge": "rgb(255 255 255 / .14)",
      "glass-highlight": "inset 0 1px 0 rgb(255 255 255 / .28)", "glass-shadow": "0 10px 30px rgb(0 0 0 / .45)", "glass-blur": "blur(28px) saturate(170%)",
      "glass-strip": "rgb(255 255 255 / .035)", "glass-hair": "rgb(255 255 255 / .10)", "glass-track": "rgb(255 255 255 / .09)", "glass-night": "rgb(0 0 0 / .28)",
    });
    expect(night.scene).toMatch(/^radial-gradient\(120% 22% at 10% 0%, #1c2227 0%, transparent 60%\),.* #050607$/);
    expect(night.scene!.match(/radial-gradient/g)).toHaveLength(5);
  });
  it("is today's flat surfaces in Day and Red light", () => {
    for (const theme of ["day", "red"] as const) expect(vars(additions, SELECTOR[theme]), theme).toMatchObject(FLAT);
  });
  it("turns off at Night, to the same flat surfaces, for reduced transparency, more contrast, and browsers with no backdrop blur", () => {
    const guards = ["@media (prefers-reduced-transparency: reduce)", "@media (prefers-contrast: more)", "@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))"];
    for (const guard of guards) {
      const at = additions.indexOf(guard);
      expect(at, guard).toBeGreaterThan(additions.indexOf(SELECTOR.red)); // after the themes, so it wins
      expect(vars(additions.slice(at), SELECTOR.night), guard).toEqual(FLAT);
    }
  });
});

describe("where raw colours may live", () => {
  it("only the scene and the sun and moon are hexes in the additions file", () => {
    const hexes = [...additions.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase()).sort();
    expect(hexes).toEqual(["#050607", "#161d1e", "#16201f", "#171c20", "#1a1e24", "#1c2227", "#4552b0", "#9a6700", "#b8c4ff", "#e05a4c", "#ffb3aa", "#ffd23f"].sort());
  });
  it("the additions load after the tokens they point at, and nothing uses them yet", () => {
    expect(globals.indexOf('@import "./waterline-additions.css"')).toBeGreaterThan(globals.indexOf('@import "./tokens.css"'));
    expect(additions).not.toMatch(/\.wl-glass|backdrop-filter:\s*var/); // classes arrive in Part B
  });
});
