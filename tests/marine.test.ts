import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alertOffice, marineParagraphs, marinePeriods } from "../src/lib/marine";

// The Grand Rapids nearshore product as recorded on 2026-11-28, cut to the Pentwater to Manistee zone.
function recorded(): string {
  const file = JSON.parse(readFileSync("fixtures/november/nws/nsh/GRR.json", "utf8")) as { body: string };
  const product = (JSON.parse(file.body) as { productText: string }).productText;
  return product.slice(product.indexOf("Pentwater to Manistee MI-")).split("$$")[0]!.trim();
}

describe("marinePeriods", () => {
  const text = recorded();
  const m = marinePeriods(text);
  it("takes the zone's name from the first line", () => expect(m.zone).toBe("Pentwater to Manistee MI"));
  it("keeps a headline, the words wrapped in dots, as issued", () => {
    expect(m.headlines).toEqual(["...SMALL CRAFT ADVISORY IN EFFECT UNTIL 7 PM EST THIS EVENING..."]);
  });
  it("names each period from the text's own marker, two-word names included", () => {
    const names = m.periods.map((p) => p.name);
    expect(names.slice(0, 4)).toEqual(["REST OF TODAY", "TONIGHT", "SUNDAY", "SUNDAY NIGHT"]);
    expect(names).toHaveLength(7);
    // The recording has no Monday night; the same marker shape is read the same way.
    expect(marinePeriods(".MONDAY NIGHT...North winds 5 to 10 knots.\n.TUESDAY...Light winds.").periods).toEqual([{ name: "MONDAY NIGHT", text: "North winds 5 to 10 knots." }, { name: "TUESDAY", text: "Light winds." }]);
    expect(m.periods[1]!.text).toMatch(/^West winds 10 to 20 knots\. Partly cloudy\./);
  });
  it("leaves a paragraph with no marker as plain text", () => {
    const plain = marinePeriods(`${text}\n\nSee the open lakes forecast for days 3 through 5.`);
    expect(plain.periods.at(-1)).toEqual({ name: null, text: "See the open lakes forecast for days 3 through 5." });
  });
  it("changes no word: zone line, headlines, names and texts add up to the product", () => {
    const again = [...m.lead, ...m.headlines, ...m.periods.map((p) => (p.name ? `.${p.name}...${p.text}` : p.text))].join(" ");
    expect(again.split(/\s+/)).toEqual(marineParagraphs(text).join(" ").split(/\s+/));
  });
  it("reads a text with no zone line or periods as plain paragraphs", () => {
    expect(marinePeriods("Winds light.\n\nWaves small.")).toEqual({ zone: null, lead: [], headlines: [], periods: [{ name: null, text: "Winds light." }, { name: null, text: "Waves small." }] });
  });
});

describe("alertOffice", () => {
  it("reads the issuing office off the end of the headline, without the state", () => {
    expect(alertOffice("Small Craft Advisory issued October 14 at 3:30AM EDT until October 14 at 7:00PM EDT by NWS Grand Rapids MI")).toBe("NWS Grand Rapids");
    expect(alertOffice("Gale Warning issued November 29 at 4:01AM EST by NWS Gaylord")).toBe("NWS Gaylord");
    expect(alertOffice("Small Craft Advisory in effect")).toBeNull();
  });
});
