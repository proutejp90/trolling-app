/**
 * Ember means "this is yours", and it appears only as small marks (docs/WATERLINE-2.md, B3):
 * a dot, a 3px bar, an underline, ember-text words, the Your log chip on ember-soft, and the home port's pin and tag.
 * Never a card's background, a band, an outline or a ring.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.(tsx?|css)$/.test(name)) yield path;
  }
}
const GENERATED = new Set(["src/styles/tokens.css", "src/styles/waterline.css", "src/styles/meridian.css"]);
const sources = [...files("src")].filter((f) => !GENERATED.has(f)).map((f) => ({ file: f, text: readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));
const hits = (re: RegExp) => sources.flatMap(({ file, text }) => [...text.matchAll(re)].map((m) => `${file}: ${m[0]}`));

describe("ember is used only as small marks", () => {
  it("is never a background, a border or a ring in a class name", () => {
    expect(hits(/\bbg-ember(?!-soft\b)[\w-]*/g)).toEqual([]);
    expect(hits(/\b(?:border|ring|outline|divide|shadow|from|to|via)-ember[\w-]*/g)).toEqual([]);
  });
  it("ember-soft is the background of the Your log chip and nothing else", () => {
    expect(hits(/\bbg-ember-soft\b/g)).toEqual([]); // the chip uses Waterline's own .wl-chip-ember class
    // The generated waterline.css sets it on .wl-chip-ember. Home H1·C adds two marks the owner approved
    // (docs/HOME-H1C.md, 2, trip card E2): the home port's pin tile and its Home port tag. My boat's home port pin is the
    // same mark (docs/MY-BOAT.md, 1 and 4).
    const soft = sources.flatMap(({ file, text }) => [...text.matchAll(/([^{}\n]*)\{[^{}]*var\(--ember-soft\)[^{}]*\}/g)].map((m) => `${file}: ${m[1]!.trim()}`));
    expect(soft.sort()).toEqual(["src/styles/boat.css: .mb-pin-set", "src/styles/home.css: .h1c-home-tag", "src/styles/home.css: .h1c-tile-ember"]);
    const chip = sources.filter(({ text }) => /wl-chip-ember|tone="ember"|tone: "ember"/.test(text)).map((s) => s.file).sort();
    // The test page, the result screen and the chip itself.
    expect(chip).toEqual(["src/app/dev/components/gallery.tsx", "src/components/quiz/result.tsx", "src/components/ui/chip.tsx"]);
  });
  it("as a fill it is only the three marks: the dot, the bar and the underline", () => {
    const fills = sources.flatMap(({ file, text }) => [...text.matchAll(/([^{}\n]*)\{[^{}]*(?:background|border|outline|box-shadow)[^;{}]*var\(--ember(?:-edge)?\)[^{}]*\}/g)].map((m) => `${file}: ${m[1]!.trim()}`));
    // The log screens add two marks the owner approved (docs/LOG-SCREENS.md, sections 1 and 6, strength O2): the Pin
    // switch's edge when on, and the 1px ring on a pinned note's icon.
    expect(fills.sort()).toEqual([
      "src/styles/log.css: .lg-pinned-ring > *", "src/styles/log.css: .lg-switch-ember:checked",
      "src/styles/waterline-additions.css: .wl-ember-bar", "src/styles/waterline-additions.css: .wl-ember-dot", "src/styles/waterline-additions.css: .wl-ember-underline",
    ]);
    // In SVG it may be the fill of a small mark, and the words may be ember-text. Nothing strokes an outline in ember.
    expect(hits(/stroke="var\(--ember[\w-]*\)"/g)).toEqual([]);
  });
});
