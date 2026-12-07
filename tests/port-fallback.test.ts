/** New ports with no shared data: the first level that exists, with its label (docs/LAKES-WALLEYE-SPEC.md, section 11). */
import { describe, expect, it } from "vitest";
import { basinName, fallbackFor, FALLBACK_PROMPT, PATTERN_LABEL } from "../src/lib/port-fallback";

const at = (port: number, basin: number, report = true) => fallbackFor({ min: 5, port_anglers: port, basin: { id: "erie_west", anglers: basin }, report: report ? { source: "michigan_dnr", report_date: "2026-08-19" } : null });

describe("the fallback order", () => {
  it("1: the port's own figures at five anglers, with no label and no prompt", () => {
    expect(at(5, 9)).toEqual({ level: "port", label: null, prompt: null });
    expect(at(12, 12).level).toBe("port");
  });
  it("2: the basin's figures when the port has four and the basin five", () => {
    expect(at(4, 5)).toEqual({ level: "basin", label: "Across the Western Basin", prompt: FALLBACK_PROMPT });
    expect(fallbackFor({ min: 5, port_anglers: 0, basin: { id: "saginaw_inner", anglers: 7 }, report: null }).label).toBe("Across inner Saginaw Bay");
  });
  it("3: the latest agency report, labeled with agency and date, when the basin has four", () => {
    expect(at(4, 4)).toEqual({ level: "report", label: "Michigan DNR report, Aug 19", prompt: FALLBACK_PROMPT });
  });
  it("4: the starting pattern when there is no report either", () => {
    expect(at(0, 0, false)).toEqual({ level: "pattern", label: PATTERN_LABEL, prompt: FALLBACK_PROMPT });
    expect(PATTERN_LABEL).toBe("Starting pattern. No catches logged here yet.");
    expect(FALLBACK_PROMPT).toBe("Log a trip to start this port's numbers.");
  });
  it("the floor is the threshold's, not a fixed five", () => {
    expect(fallbackFor({ min: 3, port_anglers: 3, basin: { id: "erie_west", anglers: 3 }, report: null }).level).toBe("port");
  });
  it("names a basin it has no name for by its id", () => {
    expect(basinName("erie_central")).toBe("erie central");
  });
});
