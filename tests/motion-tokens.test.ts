/**
 * Motion tokens (docs/MOTION-SPEC.md, section 2) and reduced motion (section 6): generated into tokens.css from
 * scripts/motion-tokens.json, mapped in tailwind.config.js, and turned into plain fades under reduced motion.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const json = JSON.parse(readFileSync("scripts/motion-tokens.json", "utf8")) as { tokens: { name: string; value: string; reduce?: string }[] };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwind = require("../tailwind.config.js");
const block = (selector: string) => { const at = tokens.indexOf(`${selector} {`); return at < 0 ? "" : tokens.slice(at, tokens.indexOf("}", at)); };

describe("motion tokens", () => {
  it("the spec's table, as written", () => {
    const want: Record<string, string> = {
      "motion-fast": "100ms", "motion-base": "150ms", "motion-slow": "200ms", "motion-max": "250ms", "motion-attn": "600ms",
      "ease-standard": "cubic-bezier(0.25, 0.1, 0.25, 1)", "ease-enter": "cubic-bezier(0.16, 1, 0.3, 1)", "ease-exit": "cubic-bezier(0.4, 0, 1, 1)",
      "ease-crossfade": "linear", // the radar's frames: equal halfway (docs/WEATHER-RADAR.md, Drawing the radar, 4)
      "shift-1": "4px", "shift-2": "8px", "shift-3": "16px", "scale-enter": "0.98", "scale-press": "0.97", stagger: "30ms",
    };
    for (const [name, value] of Object.entries(want)) expect(tokens, name).toContain(`--${name}: ${value};`);
  });

  it("nothing but the data-changed tint and the skeleton's loop runs past Meridian's 250ms cap", () => {
    const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
    const long = json.tokens.filter((t) => /^motion-/.test(t.name) && /\d(m?s)$/.test(t.value) && ms(t.value) > 250).map((t) => t.name);
    expect(long.sort()).toEqual(["motion-attn", "motion-delay-hover", "motion-loop", "motion-quiet"].sort());
  });

  it("under reduced motion, from the phone or the app's switch, every shift is 0, every scale 1, heights instant, fades capped at base", () => {
    for (const reduced of [block(':root[data-motion="reduce"]'), tokens.slice(tokens.indexOf("@media (prefers-reduced-motion: reduce)"))]) {
      for (const s of ["shift-1", "shift-2", "shift-3"]) expect(reduced).toContain(`--${s}: 0px;`);
      for (const s of ["scale-enter", "scale-press"]) expect(reduced).toContain(`--${s}: 1;`);
      expect(reduced).toContain("--motion-height: 0ms;");
      expect(reduced).toContain("--motion-slow: 150ms;");
      expect(reduced).toContain("--motion-max: 150ms;");
      // The data-changed tint stays.
      expect(reduced).not.toContain("--motion-attn");
    }
  });

  it("Tailwind names the durations and curves, keeps `out` as `enter`, and has a keyframe for each pattern", () => {
    const ext = tailwind.theme.extend;
    expect(ext.transitionDuration).toEqual({ fast: "var(--motion-fast)", base: "var(--motion-base)", slow: "var(--motion-slow)", max: "var(--motion-max)" });
    expect(ext.transitionTimingFunction).toEqual({ standard: "var(--ease-standard)", enter: "var(--ease-enter)", exit: "var(--ease-exit)", out: "var(--ease-enter)" });
    for (const k of ["fade-in", "fade-out", "rise", "rise-2", "pop", "slide-from-right", "slide-from-left", "skeleton", "tint"]) {
      expect(ext.keyframes[k], k).toBeDefined();
      expect(ext.animation[k], k).toMatch(/var\(--motion-/);
    }
  });
});
