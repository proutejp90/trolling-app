// Netlify scheduled function: asks the app to read a little more of one store's price list every 10 minutes
// (docs/PRICES.md, A4). A scheduled function gets 30 seconds, so one run keeps to 15 seconds of new pages and
// the next run carries on from where it stopped. Untested until the site is deployed.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("URL or CRON_SECRET is not set", { status: 500 });
  const res = await fetch(`${base}/api/jobs/prices`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  return new Response(await res.text(), { status: res.status });
};

export const config = { schedule: "*/10 * * * *" };
