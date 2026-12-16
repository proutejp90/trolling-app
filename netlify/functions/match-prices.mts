// Netlify scheduled function: asks the app to match a few more store listings to the catalog every 10 minutes,
// five minutes after each price sync (docs/PRICES.md, B2). 5, 15, 25... past the hour, UTC. A scheduled function
// gets 30 seconds, so one run keeps to about 26 seconds of work. Untested until the site is deployed.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("URL or CRON_SECRET is not set", { status: 500 });
  const res = await fetch(`${base}/api/jobs/prices/match`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  return new Response(await res.text(), { status: res.status });
};

export const config = { schedule: "5-55/10 * * * *" };
