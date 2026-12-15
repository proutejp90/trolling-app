import { describe, expect, it } from "vitest";
import { priceStores, priceStoresFrom } from "../seed/price-stores";

describe("the price stores seed", () => {
  it("is the eight stores that passed the probe, by the name shown to anglers", () => {
    expect(priceStores.map((s) => s.domain).sort()).toEqual(["anglingsports.ca", "capt-chuck.com", "discounttackle.com", "fishertacklecompany.com", "fishingworld.ca", "lakemichiganangler.com", "reelmichigananglers.com", "tangledtacklecompany.com"]);
    expect(priceStores.find((s) => s.domain === "capt-chuck.com")!.name).toBe("Captain Chuck's II");
    expect(priceStores.find((s) => s.domain === "reelmichigananglers.com")!.name).toBe("Reel Michigan Anglers");
  });
  it("starts a Canadian store paused and not shipping to the US", () => {
    for (const s of priceStores) {
      const canadian = s.domain.endsWith(".ca");
      expect(s.currency).toBe(canadian ? "CAD" : "USD");
      expect(s.status).toBe(canadian ? "paused" : "active");
      expect(s.ships_to_us).toBe(!canadian);
    }
  });
  it("leaves out every store that did not pass", () => {
    const csv = "name,domain,result,http_status,currency\nA,a.example,pass,200,USD\nB,b.example,blocked,403,\nC,,no_domain,,\nD,d.example,not_shopify,404,\n";
    expect(priceStoresFrom(csv)).toEqual([{ name: "A", domain: "a.example", currency: "USD", ships_to_us: true, status: "active" }]);
  });
});
