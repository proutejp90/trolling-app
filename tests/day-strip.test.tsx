// @vitest-environment jsdom
/** Waterline's DayStrip: the chosen day is scrolled into view whenever the choice changes. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayStrip, type Day } from "../src/components/ui/day-strip";

const days: Day[] = [
  { date: "2026-11-29", weekday: "Today", day: "29" }, { date: "2026-11-30", weekday: "Mon", day: "30" }, { date: "2026-12-01", weekday: "Tue", day: "1" },
  { date: "2026-12-02", weekday: "Wed", day: "2" }, { date: "2026-12-03", weekday: "Thu", day: "3" }, { date: "2026-12-04", weekday: "Fri", day: "4" }, { date: "2026-12-05", weekday: "Sat", day: "5" },
];

describe("DayStrip", () => {
  let scrolled: { text: string; options: unknown }[];
  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element, options?: unknown) { scrolled.push({ text: this.textContent ?? "", options }); });
  });
  afterEach(() => cleanup());
  const strip = (value: string | null, other = false, onChange = vi.fn(), onOther = vi.fn()) => <DayStrip days={days} value={value} other={other} onChange={onChange} onOther={onOther} />;

  it("lists the days as toggles, weekday over date, with Other last, and only the chosen one pressed", () => {
    render(strip("2026-11-30"));
    const buttons = screen.getByRole("group", { name: "Day" }).querySelectorAll("button");
    expect([...buttons].map((b) => b.textContent)).toEqual(["Today29", "Mon30", "Tue1", "Wed2", "Thu3", "Fri4", "Sat5", "Other…"]);
    expect([...buttons].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent)).toEqual(["Mon30"]);
  });

  it("scrolls the chosen day into view when the choice changes, so it is never off-screen", () => {
    const { rerender } = render(strip("2026-11-29"));
    expect(scrolled.at(-1)).toEqual({ text: "Today29", options: { inline: "nearest", block: "nearest" } });
    rerender(strip("2026-12-05"));
    expect(scrolled.at(-1)).toEqual({ text: "Sat5", options: { inline: "nearest", block: "nearest" } });
    const calls = scrolled.length;
    rerender(strip("2026-12-05")); // nothing changed: nothing moves
    expect(scrolled).toHaveLength(calls);
  });

  it("Other is the pressed toggle for a date outside the strip, is scrolled to, and no day is pressed with it", () => {
    const { rerender } = render(strip("2026-11-29"));
    rerender(strip("2027-07-15", true));
    expect(scrolled.at(-1)!.text).toBe("Other…");
    const pressed = [...screen.getByRole("group").querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
    expect(pressed).toEqual(["Other…"]);
  });

  it("tapping a day or Other tells the screen, which decides what is chosen", () => {
    const onChange = vi.fn(), onOther = vi.fn();
    render(strip("2026-11-29", false, onChange, onOther));
    fireEvent.click(screen.getByRole("button", { name: /Wed/ }));
    expect(onChange).toHaveBeenCalledWith("2026-12-02");
    fireEvent.click(screen.getByRole("button", { name: "Another day" }));
    expect(onOther).toHaveBeenCalledTimes(1);
  });
});
