import { describe, expect, test } from "vitest";
import { charterMonths, monthLine, parseCsv, rateStep, seasonAnswer, sitePorts, usualByMonth, type CharterMonth } from "@/lib/charter";

// The shape of the DNR's two files (DNR-Fish-Charter, 16 Dec 2026), cut down to a few rows.
const SITES = `Site,Lake,Port,Statd,Unit,Grid,Alpha-Grid
124,MI,FRANKFORT-ELBERTA,MM5,MM-5,1011,lm_1011
149,MI,MUSKEGON,MM7,MM-7,1810,lm_1810
149,MI,MUSKEGON,MM7,MM-7,1809,lm_1809
156,MI,HOLLAND STATE PARK,MM8,MM-8,2111,lm_2111
164,MI,ST. JOSEPH,MM8,MM-8,2509,lm_2509
999,MI,CHARLEVOIX,MM3,MM-3,300,lm_300`;
const HEAD = `"","Report_Year","Report_Month","Lake_3","Unit","Alpha_Grid","effort_angler_hours","Kept_RBT","Kept_CHS","Kept_BNT","Kept_COS","Kept_OTH","Kept_WAE","Kept_NOC","Kept_LAT","Kept_YEP","Kept_SMB","Kept_MUS","Released_RBT","Released_CHS","Released_BNT","Released_COS","Released_OTH","Released_WAE","Released_NOC","Released_LAT","Released_YEP","Released_SMB","Released_MUS"`;
//                                        hrs  RBT CHS BNT COS OTH WAE NOC LAT YEP SMB MUS | released ...
const CHARTER = [HEAD,
  `"1",2024,8,"MI","MM-7","lm_1810",100,2,10,0,4,0,0,0,3,0,0,0,0,2,0,0,0,0,0,1,0,0,0`,
  `"2",2024,8,"MI","MM-7","lm_1809",50,0,5,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`,
  `"3",2024,8,"MI","MM-8","lm_2111",40,0,4,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`,
  `"4",2024,8,"MI","MM-3","lm_300",80,0,9,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`,
  `"5",2024,8,"MI","MM-9","lm_9999",20,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`,
  `"6",2024,8,"HU","MH-1","hu_101",30,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0`,
].join("\n");

describe("reading the DNR's files", () => {
  test("parseCsv reads quoted and bare fields", () => {
    expect(parseCsv(`"a","b c",d\n1,"2",3\n`)).toEqual([["a", "b c", "d"], ["1", "2", "3"]]);
  });
  test("sitePorts maps each Lake Michigan grid to one of the app's ports by name; others are left out", () => {
    const m = sitePorts(SITES);
    expect(m.get("lm_1011")).toBe("Frankfort");
    expect(m.get("lm_2111")).toBe("Holland");
    expect(m.get("lm_2509")).toBe("St. Joseph");
    expect(m.get("lm_1809")).toBe("Muskegon");
    expect(m.has("lm_300")).toBe(false); // Charlevoix is not one of the app's ports
  });
  test("charterMonths sums a port's grids for a month, kept and released apart, and counts what it could not place", () => {
    const out = charterMonths(CHARTER, sitePorts(SITES));
    const musk = out.rows.find((r) => r.port === "Muskegon")!;
    expect(musk).toEqual({ port: "Muskegon", year: 2024, month: 8, hours: 150, catch: { chinook: { kept: 15, released: 2 }, coho: { kept: 5, released: 0 }, steelhead: { kept: 2, released: 0 }, lake_trout: { kept: 3, released: 1 } } });
    expect(out.rows.map((r) => r.port).sort()).toEqual(["Holland", "Muskegon"]);
    // Lake Michigan hours outside the app's ports (Charlevoix's grid and an unlisted one); Lake Huron is not counted at all.
    expect(out).toMatchObject({ lake_hours: 290, placed_hours: 190 });
  });
});

const month = (year: number, m: number, hours: number, chinook: number, coho = 0): CharterMonth =>
  ({ port: "Muskegon", year, month: m, hours, catch: { chinook: { kept: chinook, released: 0 }, ...(coho ? { coho: { kept: coho, released: 0 } } : {}) } });

describe("usualByMonth", () => {
  const rows = [
    // Old years fall outside a 10-year window ending at the newest year in the file.
    month(2010, 8, 5000, 2000),
    ...[2016, 2018, 2020, 2022, 2024, 2025].map((y) => month(y, 8, 1000, 200, 50)),
    month(2025, 5, 300, 60), month(2024, 5, 300, 90),
    month(2025, 11, 40, 20),
  ];
  const u = usualByMonth(rows, { years: 10, minHours: 500, minYears: 3 })!;
  test("the window is the last N years of the file", () => {
    expect(u).toMatchObject({ from_year: 2016, to_year: 2025 });
  });
  test("a month's rate is its fish over its hours across the window, per 100 angler hours, kept and released together", () => {
    const aug = u.months.find((m) => m.month === 8)!;
    expect(aug).toMatchObject({ hours: 6000, years: 6, shown: true });
    expect(aug.species).toEqual([{ species: "chinook", fish: 1200, per100: 20 }, { species: "coho", fish: 300, per100: 5 }]);
  });
  test("a month with too few hours or too few years has no rate shown, but says why", () => {
    const may = u.months.find((m) => m.month === 5)!;
    expect(may).toMatchObject({ hours: 600, years: 2, shown: false });
    expect(u.months.find((m) => m.month === 11)).toMatchObject({ hours: 40, years: 1, shown: false });
  });
  test("months come in calendar order, and only months with any hours", () => {
    expect(u.months.map((m) => m.month)).toEqual([5, 8, 11]);
  });
  test("no rows: null", () => {
    expect(usualByMonth([], { years: 10, minHours: 500, minYears: 3 })).toBeNull();
  });
});

describe("rateStep", () => {
  test("fixed breaks on fish per 100 angler hours, so ports compare", () => {
    expect([0.5, 2, 5, 10, 20, 40].map(rateStep)).toEqual([1, 2, 3, 4, 5, 5]);
  });
});

describe("seasonAnswer, for Ask's get_season", () => {
  const u = usualByMonth([...[2020, 2021, 2022].map((y) => month(y, 7, 400, 80, 8))], { years: 10, minHours: 500, minYears: 3 })!;
  test("one month and one fish: the rate with its hours and years", () => {
    expect(seasonAnswer(u, "Muskegon", { species: "chinook", month: 7 })).toEqual({
      available: true, port: "Muskegon", from_year: 2020, to_year: 2022,
      months: [{ month: 7, hours: 1200, years: 3, species: [{ species: "chinook", fish: 240, per100: 20 }] }],
    });
  });
  test("a fish the logs hold none of in that month is said as none", () => {
    expect(seasonAnswer(u, "Muskegon", { species: "lake_trout", month: 7 })).toMatchObject({ available: true, months: [{ month: 7, species: [] }] });
  });
  test("a month with too few hours is not given a rate", () => {
    const thin = usualByMonth([month(2025, 4, 100, 10)], { years: 10, minHours: 500, minYears: 3 })!;
    expect(seasonAnswer(thin, "Muskegon", { month: 4 })).toEqual({ available: false, note: "Too few charter hours at Muskegon in April to give a rate." });
  });
  test("no data for the port", () => {
    expect(seasonAnswer(null, "Leland", {})).toEqual({ available: false, note: "No charter data for Leland." });
  });
});

describe("monthLine, the card's line about this month", () => {
  const u = usualByMonth([2021, 2022, 2023].flatMap((y) => [month(y, 8, 400, 80, 12), month(y, 11, 10, 1)]), { years: 10, minHours: 500, minYears: 3 })!;
  test("a month with a rate names its top fish", () => {
    expect(monthLine(u, 8)).toBe("In August, charter boats here caught about 20 Chinook and 3 coho per 100 angler hours.");
  });
  test("a month with too few hours says so", () => {
    expect(monthLine(u, 11)).toBe("In November, too few charter hours here to give a rate.");
  });
  test("a month with no hours at all says so", () => {
    expect(monthLine(u, 1)).toBe("In January, the charter logs hold no trips here.");
  });
});
