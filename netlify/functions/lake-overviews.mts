// Netlify scheduled function: stores the lake map's ports five minutes after each half-hourly refresh,
// so a visitor's map reads a ready-made row and does not build a plan for every port.
export default async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("URL or CRON_SECRET is not set", { status: 500 });
  const res = await fetch(`${base}/api/jobs/overview`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  return new Response(await res.text(), { status: res.status });
};

export const config = { schedule: "5,35 * * * *" };
