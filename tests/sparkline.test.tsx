// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Sparkline } from "../src/components/charts/sparkline";
import { fromNorthOrEast } from "../src/components/charts/wind-strip";

afterEach(cleanup);

describe("Sparkline", () => {
  const hours = (missing: number[]) => Array.from({ length: 48 }, (_, i) => ({ x: i, y: 55 + Math.sin(i / 5) })).filter((p) => !missing.includes(p.x));
  it("draws one line when every hour is there, with the latest point marked", () => {
    const { container } = render(<Sparkline points={hours([])} label="Water temperature, last 48 hours. Latest 55.2 °F" />);
    expect(screen.getByRole("img", { name: "Water temperature, last 48 hours. Latest 55.2 °F" })).toBeTruthy();
    expect(container.querySelectorAll("path")).toHaveLength(1);
    expect(container.querySelectorAll("circle")).toHaveLength(1);
  });
  it("draws a gap where hours are missing: two lines that do not join", () => {
    const { container } = render(<Sparkline points={hours([20, 21, 22, 23])} label="gap" />);
    const paths = [...container.querySelectorAll("path")].map((p) => p.getAttribute("d")!);
    expect(paths).toHaveLength(2);
    // The first line ends before the gap and the second begins after it.
    const xs = (d: string) => d.slice(1).split("L").map((pt) => Number(pt.split(",")[0]));
    expect(Math.max(...xs(paths[0]!))).toBeLessThan(Math.min(...xs(paths[1]!)));
  });
  it("a reading on its own between two gaps is a dot, and too few readings draw nothing", () => {
    const { container } = render(<Sparkline points={hours([10, 12])} label="lone" />);
    expect(container.querySelectorAll("circle")).toHaveLength(2); // the lone reading and the latest point
    cleanup();
    expect(render(<Sparkline points={[{ x: 0, y: 5 }]} label="one" />).container.querySelector("svg")).toBeNull();
  });
});

describe("the hours the wind strip fills", () => {
  it("are the ones the upwelling rule counts: wind from the north or east", () => {
    expect([0, 45, 90, 135, 315, 350].every(fromNorthOrEast)).toBe(true);
    expect([136, 180, 225, 270, 314].some(fromNorthOrEast)).toBe(false);
  });
});
