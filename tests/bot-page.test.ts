import { describe, expect, it } from "vitest";
import { BOT_NAME, BOT_ROBOTS_RULE, BOT_SECTIONS, BOT_USER_AGENT } from "../src/lib/bot-page";
import { robotsDisallows, USER_AGENT } from "../src/server/prices/probe";

describe("the bot page's words", () => {
  it("names the robot exactly as the probe announces itself", () => {
    expect(BOT_USER_AGENT).toBe(USER_AGENT);
    expect(USER_AGENT.startsWith(`${BOT_NAME}/`)).toBe(true);
  });
  it("gives a robots.txt rule that the probe itself obeys", () => {
    expect(BOT_ROBOTS_RULE).toContain(`User-agent: ${BOT_NAME}`);
    expect(robotsDisallows(BOT_ROBOTS_RULE)).toBe(true);
    expect(robotsDisallows(`User-agent: *\nDisallow: /cart\n\n${BOT_ROBOTS_RULE}`)).toBe(true);
  });
  it("says what it reads, how it behaves and how to stop it", () => {
    expect(BOT_SECTIONS.map((s) => s.heading)).toEqual(["What it is", "What it reads", "How it behaves", "How to stop it"]);
    for (const s of BOT_SECTIONS) expect(s.body.length).toBeGreaterThan(0);
  });
});
