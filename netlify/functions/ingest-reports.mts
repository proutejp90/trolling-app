// Netlify scheduled function: reads the Michigan DNR weekly fishing report.
// The DNR sends it on Wednesday afternoons. This runs Thursday morning, and again
// on Monday in case Thursday's run found nothing. That is at most twice a week.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("URL or CRON_SECRET is not set", { status: 500 });
  const res = await fetch(`${base}/api/jobs/reports`, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" });
  return new Response(await res.text(), { status: res.status });
};

export const config = { schedule: "10 13 * * 4,1" };
