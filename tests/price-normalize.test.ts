/** The price normalizer against the ways the eight stores name things (docs/PRICES.md, B1). Names are from the recorded store pages. */
import { describe, expect, it } from "vitest";
import { brandsOf, fold, listingFinish, listingSize, parseSize, squash, type Brand } from "../src/server/prices/normalize";

const BRANDS: Brand[] = [
  { id: "ms", name: "Michigan Stinger", aliases: ["mistinger"] },
  { id: "dw", name: "Dreamweaver", aliases: [] },
  { id: "moon", name: "Moonshine Lures", aliases: [] },
  { id: "atm", name: "A-TOM-MIK", aliases: [] },
  { id: "howie", name: "Howie Tackle", aliases: [] },
  { id: "yak", name: "Yakima Bait", aliases: [] },
  { id: "ss", name: "Silver Streak", aliases: [] },
  { id: "wolv", name: "Wolverine Tackle", aliases: [] },
  { id: "cc", name: "Cotton Cordell", aliases: ["cotton cordel"] },
  { id: "pt", name: "Pro-Troll", aliases: [] },
];
const ids = (vendor: string | null, title: string, store = "Some Store") => brandsOf({ vendor, product_title: title }, store, BRANDS).map((b) => b.id).sort();

describe("fold", () => {
  it("lowercases, drops punctuation and marks, and collapses spaces", () => {
    expect(fold("  Rapala Husky Jerk® HJ12   Pink-Tiger ")).toBe("rapala husky jerk hj12 pink tiger");
    expect(fold("Lance’s Perfect Margarita")).toBe(fold("Lances Perfect Margarita"));
    expect(fold("Glow/UV Purple Haze")).toBe("glow uv purple haze");
  });
  it("folds w/ and &", () => {
    expect(fold("Green w/ White Stripe")).toBe("green with white stripe");
    expect(fold("B & G Monkey Puke")).toBe("b and g monkey puke");
  });
  it("squash ignores spacing and hyphens altogether", () => {
    expect(squash("Spin Doctor")).toBe(squash("Spindoctor"));
    expect(squash("A-TOM-MIK")).toBe(squash("ATOM-MIK"));
    expect(squash("Pro Troll")).toBe(squash("Pro-Troll"));
  });
});

describe("parseSize", () => {
  it.each([
    ["3-3/4", 3.75], ["3.75in", 3.75], ['3 3/4"', 3.75], ['Dreamweaver Spoon 3.75"', 3.75], ['4 3/8" / Ghost Minnow', 4.375], ["8’’ Glow UV Hulk", 8],
    ["Pro Troll 11 inch Flashers", 11], ["3.5 Inch", 3.5], ["1-1/4'' (W2) / Clown", 1.25], ['Magnum 5" / Blue Hulk', 5], ["6-3/16\" 5/8 oz", 6.1875], ["2-1/4in", 2.25],
  ])("%s is %s inches", (text, inches) => { expect(parseSize(text).inches).toBe(inches); });
  it("does not read a weight, a pack, a hook size or a bare number as inches", () => {
    for (const text of ["3/4 oz", "1/12oz / Bloody Nose", "Zipper Fly McLovin 3pk", "Mag Lip 3.5", "10/0 hook - 2 pack", "#4", "Size 14", "42nd Spoon"]) expect(parseSize(text).inches, text).toBeNull();
  });
  it("keeps Magnum, Standard, Mini and Jr as size words", () => {
    expect(parseSize("Magnum").word).toBe("magnum");
    expect(parseSize("Fuzzy Bear Mag Dirty Shirley SG").word).toBe("magnum");
    expect(parseSize("Standard").word).toBe("standard");
    expect(parseSize("Silver Streak Mini").word).toBe("mini");
    expect(parseSize("Reef Stalker Jr.").word).toBe("jr");
    expect(parseSize("Blue Dolphin").word).toBeNull();
  });
  it("hands back the text without the size", () => {
    expect(fold(parseSize('Magnum 5" / Blue Hulk').rest)).toBe("blue hulk");
    expect(fold(parseSize("Cerise Black Bill / 3.5 Inch").rest)).toBe("cerise black bill");
    expect(fold(parseSize('Spindoctor 8" Lances Perfect Margarita').rest)).toBe("spindoctor lances perfect margarita");
  });
});

describe("brandsOf", () => {
  it("reads the vendor, through its usual trimmings and the aliases", () => {
    expect(ids("Dreamweaver Lure Co.", "Fuzzy Bear Mag Dirty Shirley SG")).toEqual(["dw"]);
    expect(ids("Howie's Tackle, LLC.", "Howie's Fly Glitter Mirage")).toEqual(["howie"]);
    expect(ids("Moonshine Lure Co.", "RV Spoon GLT Custom Flipper")).toEqual(["moon"]);
    expect(ids("MIStinger", "Michigan Stinger Spoons")).toEqual(["ms"]);
    expect(ids("ATOM-MIK", "A-Tom-Mik Tournament Series")).toEqual(["atm"]);
    expect(ids("COTTON CORDEL", "Cotton Cordell Big O - 2in")).toEqual(["cc"]);
    expect(ids("Yakima Bait", "Yakima Bait Mag Lip Plug - 3.5 Inch")).toEqual(["yak"]);
  });
  it("reads the title when the vendor is the store or empty", () => {
    expect(ids("Tangled Tackle Co.", "Moonshine Lures Moonmaster Raspberry Carbon", "Tangled Tackle Co")).toEqual(["moon"]);
    expect(ids(" Lake Michigan Angler ", "Dreamweaver Action Fly - Picked Sunshine", "Lake Michigan Angler")).toEqual(["dw"]);
    expect(ids(null, "Pro Troll 11 inch Flashers")).toEqual(["pt"]);
    expect(ids("mag lip", "Yakima Mag Lip 3.5")).toEqual(["yak"]);
  });
  it("gives both makers when a title names two", () => {
    expect(ids("WOLVERINE", "Wolverine Tackle Silver Streak Magnum Spoon")).toEqual(["ss", "wolv"]);
  });
  it("gives none for a maker the catalog does not have, and is not fooled by one word of a name", () => {
    expect(ids("RMA Tackle Co", "Jupiter Trolling Spoon", "Reel Michigan Anglers")).toEqual([]);
    expect(ids("Owner", "Owner Stinger Treble Size 4")).toEqual([]);
    expect(ids("Berkley", "Berkley PowerBait Saltwater Paddlin' PowerStinger - 4.25 Inch")).toEqual([]);
  });
});

describe("listingSize and listingFinish", () => {
  const l = (product_title: string, variant_title: string | null) => ({ product_title, variant_title });
  it("takes the colour from the variant when the variant has one", () => {
    expect(listingFinish(l("Michigan Stinger Spoons", "Stinger / Modified Green Dolphin"))).toBe("stinger modified green dolphin");
    expect(listingFinish(l("Yakima Bait Mag Lip Plug - 3.5 Inch", "Cerise Black Bill / 3.5 Inch"))).toBe("cerise black bill");
    expect(listingFinish(l("Moonshine RV Trolling Spoons", 'Magnum 5" / Blue Hulk'))).toBe("blue hulk");
    expect(listingFinish(l("A-Tom-Mik Tournament Series", "Big Fin Glow"))).toBe("big fin glow");
  });
  it("takes it from the product title when the variant is only a size, or there is none", () => {
    expect(listingFinish(l("RV Spoon GLT Custom Flipper", "Magnum"))).toBe("rv spoon glt custom flipper");
    expect(listingFinish(l('Spindoctor 8" Lances Perfect Margarita', null))).toBe("spindoctor lances perfect margarita");
    expect(listingFinish(l("Jupiter Trolling Spoon", null))).toBe("jupiter trolling spoon");
  });
  it("drops the words it is told to: brand, model and type", () => {
    expect(listingFinish(l('Spindoctor 8" Lances Perfect Margarita', null), ["Spin Doctor"])).toBe("lances perfect margarita");
    expect(listingFinish(l("Moonshine Lures Moonmaster Raspberry Carbon", "Standard"), ["Moonshine Lures", "Moonmaster RV", "Moonmaster"])).toBe("raspberry carbon");
    expect(listingFinish(l("Howie's Fly Glitter Mirage", null), ["Howie Tackle", "Howie Fly", "Howies Fly"])).toBe("glitter mirage");
    expect(listingFinish(l("Dreamweaver Meat Rig Irish Cow", null), ["Dreamweaver", "Meat Rig"])).toBe("irish cow");
  });
  it("reads the size from the variant first, then the title", () => {
    expect(listingSize(l("Moonshine RV Trolling Spoons", 'Magnum 5" / Blue Hulk'))).toMatchObject({ inches: 5, word: "magnum" });
    expect(listingSize(l("RV Spoon GLT Custom Flipper", "Standard"))).toMatchObject({ inches: null, word: "standard" });
    expect(listingSize(l('Dreamweaver Spoon 3.75"', "42nd Spoon"))).toMatchObject({ inches: 3.75, word: null });
    expect(listingSize(l("Michigan Stinger Magnum", "Alewife"))).toMatchObject({ inches: null, word: "magnum" });
  });
});
