/** Time of day from the clock: which window a moment falls in, from the port's sunrise and sunset. */
import { describe, expect, it } from "vitest";
import { clockReading, clockWindow, type ClockLimits } from "../src/server/clock";

const limits: ClockLimits = { lowLightMinutes: 45, firstLightEndH: 1.5, middayStartH: 4, eveningStartH: 2.5, maxSkewMinutes: 10 };
// A late October day at a Michigan port: sunrise 7:50 AM, sunset 6:40 PM, Eastern daylight time.
const sun = { sunrise: new Date("2026-10-20T11:50:00Z"), sunset: new Date("2026-10-20T22:40:00Z") };
const at = (hhmm: string) => new Date(`2026-10-20T${hhmm}:00-04:00`);

describe("named windows", () => {
  it("names the window a moment falls in", () => {
    expect(clockWindow(sun, at("10:17"), limits)).toBe("morning");
    expect(clockWindow(sun, at("05:00"), limits)).toBe("dark");
    expect(clockWindow(sun, at("07:10"), limits)).toBe("first_light"); // 40 minutes before sunrise
    expect(clockWindow(sun, at("13:00"), limits)).toBe("midday");
    expect(clockWindow(sun, at("17:00"), limits)).toBe("evening");
    expect(clockWindow(sun, at("20:30"), limits)).toBe("dark");
  });

  it("each window starts where the one before ends", () => {
    expect(clockWindow(sun, at("07:04"), limits)).toBe("dark");
    expect(clockWindow(sun, at("07:05"), limits)).toBe("first_light"); // 45 minutes before sunrise
    expect(clockWindow(sun, at("09:19"), limits)).toBe("first_light");
    expect(clockWindow(sun, at("09:20"), limits)).toBe("morning");     // 1.5 hours after sunrise
    expect(clockWindow(sun, at("11:50"), limits)).toBe("midday");      // 4 hours after sunrise
    expect(clockWindow(sun, at("16:10"), limits)).toBe("evening");     // 2.5 hours before sunset
    expect(clockWindow(sun, at("19:24"), limits)).toBe("evening");
    expect(clockWindow(sun, at("19:25"), limits)).toBe("dark");        // 45 minutes after sunset
  });
});

describe("the clock reading for today", () => {
  const server = at("10:17");
  it("opened at 10:17 AM with a 7:50 sunrise: morning, from the phone, and the next change is at midday", () => {
    const c = clockReading(sun, server, at("10:16"), limits)!;
    expect(c).toMatchObject({ window: "morning", source: "Your phone", use: "now", after_evening: false });
    expect(c.at).toBe(at("10:16").toISOString());
    expect(c.next_change_at).toBe(at("11:50").toISOString());
  });

  it("opened at 5:00 AM in the dark: first light is prefilled for today", () => {
    expect(clockReading(sun, at("05:00"), at("05:00"), limits)).toMatchObject({ window: "dark", use: "first_light", after_evening: false, next_change_at: at("07:05").toISOString() });
  });

  it("opened an hour after the evening window ends: today stays, and tomorrow is offered", () => {
    expect(clockReading(sun, at("20:25"), at("20:25"), limits)).toMatchObject({ window: "dark", use: "now", after_evening: true });
  });

  it("a phone clock more than 10 minutes off is not believed: the server's time is used and labeled Default", () => {
    expect(clockReading(sun, server, at("10:40"), limits)).toMatchObject({ source: "Default", at: server.toISOString() });
    expect(clockReading(sun, server, at("10:26"), limits)!.source).toBe("Your phone");
    expect(clockReading(sun, server, null, limits)).toMatchObject({ source: "Default", at: server.toISOString() });
  });

  it("with no sunrise to go by, nothing is named", () => {
    expect(clockReading(null, server, server, limits)).toBeNull();
  });
});

describe("the clock in a recommendation", async () => {
  const { recommend } = await import("../src/server/recommend");
  const { sunTimes } = await import("../src/server/sun");
  const { ports } = await import("../seed/ports");
  const port = ports.find((p) => p.name === "Muskegon")!;
  const rise = sunTimes("2026-10-20", port.lat, port.lon)!;
  const hoursAfterRise = (h: number) => new Date(rise.sunrise.getTime() + h * 3_600_000);
  const ask = (now: Date, extra: object = {}, device: Date | null = now) =>
    recommend({ port: "Muskegon", date: "2026-10-20", answers: { clarity: "clear" }, ...(device ? { device_time: device.toISOString() } : {}), ...extra }, { db: null, now });
  const time = (r: Awaited<ReturnType<typeof ask>>) => r.prefilled.find((p) => p.field === "time_window")!;

  it("two and a half hours after sunrise: morning, from the phone, worked out for the exact time", async () => {
    const r = await ask(hoursAfterRise(2.45));
    expect(time(r)).toMatchObject({ value: "morning", source: "Your phone" });
    expect(r.clock).toMatchObject({ window: "morning", use: "now", after_evening: false });
    expect(r.conditions.hours_after_sunrise).toBeCloseTo(2.5, 0);
    expect(r.conditions.time_window).toBe("now");
  });

  it("in the dark before sunrise, today's first light is what is worked out", async () => {
    const r = await ask(hoursAfterRise(-3));
    expect(time(r)).toMatchObject({ value: "first_light", source: "Your phone" });
    expect(r.conditions.time_window).toBe("first_light");
    expect(r.conditions.is_today).toBe(true);
  });

  it("an hour after the evening window ends, today stays and the clock says so", async () => {
    const r = await ask(new Date(rise.sunset.getTime() + 1.75 * 3_600_000));
    expect(r.clock).toMatchObject({ window: "dark", after_evening: true });
    expect(r.day.is_today).toBe(true);
  });

  it("a window the angler picks for today wins and is marked as their answer; the clock's reading is kept beside it", async () => {
    const r = await ask(hoursAfterRise(2.45), { time_window: "evening" });
    expect(time(r)).toMatchObject({ value: "evening", source: "Your answer", data_value: "morning" });
    expect(r.conditions.time_window).toBe("evening");
  });

  it("a phone that sends no time, or a wrong one, gets the server's, labeled Default", async () => {
    expect(time(await ask(hoursAfterRise(2.45), {}, null)).source).toBe("Default");
    expect(time(await ask(hoursAfterRise(2.45), {}, hoursAfterRise(6)))).toMatchObject({ value: "morning", source: "Default" });
  });

  it("another day has no clock: it starts at first light", async () => {
    const r = await recommend({ port: "Muskegon", date: "2026-10-22", answers: { clarity: "clear" }, device_time: hoursAfterRise(2).toISOString() }, { db: null, now: hoursAfterRise(2) });
    expect(r.clock).toBeNull();
    expect(time(r)).toMatchObject({ value: "first_light", source: "Default" });
  });
});
