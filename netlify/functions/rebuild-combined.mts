// Netlify scheduled function: rebuilds the combined figures from the logs of anglers who said yes
// (docs/ACCOUNTS-PRIVACY.md). Nightly, at 3:20 AM Eastern, when nobody is asking for a setup.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("URL or CRON_SECRET is not set", { status: 500 });
  const res = await fetch(`${base}/api/jobs/combined`, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" });
  return new Response(await res.text(), { status: res.status });
};

export const config = { schedule: "20 8 * * *" };
