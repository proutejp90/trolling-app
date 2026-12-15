/**
 * The words on /bot, the page WaypointPriceBot's User-Agent points to (scripts/probe-stores.ts). A shop owner
 * who finds the robot in their logs lands here. Every sentence has to be true of what the script does:
 * tests/bot-page.test.ts holds the name and the robots.txt rule to the script itself.
 */
export const BOT_NAME = "WaypointPriceBot";
export const BOT_USER_AGENT = `${BOT_NAME}/1.0 (+https://waypointtrolling.com/bot)`;
/** What a shop adds to robots.txt to keep the robot out. */
export const BOT_ROBOTS_RULE = `User-agent: ${BOT_NAME}\nDisallow: /`;

export interface BotSection { heading: string; body: string[] }

export const BOT_SECTIONS: BotSection[] = [
  { heading: "What it is", body: ["Waypoint is an app for Great Lakes trolling anglers. WaypointPriceBot is its robot. It checks which tackle shops publish a product list, so the app can point anglers to shops that sell a lure and show what it costs there."] },
  { heading: "What it reads", body: ["Your robots.txt first. Then the public product list a Shopify store publishes (products.json) and the store's public details (meta.json), which give product names, prices and the store's currency.", "Nothing behind a sign-in. No carts, no checkouts, no customer or order data. It never sends anything to your shop but these page requests."] },
  { heading: "How it behaves", body: ["It asks for at most one page a second from any one shop, and a handful of pages in a visit.", "It obeys robots.txt. If your shop answers that a page is refused or not there, it stops and does not try another way. If your shop says it is busy, it waits 30 seconds, tries once more and then stops."] },
  { heading: "How to stop it", body: ["Add these two lines to your robots.txt and it will stay out:"] },
];
