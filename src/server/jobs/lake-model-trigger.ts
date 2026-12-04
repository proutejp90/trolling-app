/**
 * Starts the GitHub lake-model job (`.github/workflows/lake-model.yml`) from a Netlify schedule. GitHub's own
 * schedule skipped most runs (about one a day of four, none from Dec 2 07:12 UTC to Dec 3), which left the lake map
 * without its temperature and break layer; a run started this way begins at once. The job itself stays on GitHub:
 * it takes about 11 minutes, and a Netlify scheduled function may run for 30 seconds.
 *
 * Needs GITHUB_DISPATCH_TOKEN in Netlify's environment: a fine-grained token for this repository with
 * "Actions: Read and write" and nothing else.
 */
export const LAKE_MODEL_SCHEDULE = "35 3,9,15,21 * * *";

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

export async function startLakeModel(env: Record<string, string | undefined>, fetchFn: Fetch): Promise<{ ok: boolean; status: number; message: string }> {
  const token = env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return { ok: false, status: 500, message: "GITHUB_DISPATCH_TOKEN is not set." };
  const repo = env.GITHUB_REPOSITORY?.trim() || "proutejp90/trolling-app";
  const res = await fetchFn(`https://api.github.com/repos/${repo}/actions/workflows/lake-model.yml/dispatches`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "content-type": "application/json", "user-agent": "tern-lake-model-trigger" },
    body: JSON.stringify({ ref: "main" }),
  });
  // GitHub answers 204, which cannot carry a message; the function answers 200 with one.
  if (res.ok) return { ok: true, status: 200, message: "Lake model job started on GitHub." };
  let why = "";
  try { why = String(((await res.json()) as { message?: unknown }).message ?? ""); } catch { /* no body */ }
  return { ok: false, status: res.status, message: `GitHub refused (${res.status}): ${why.replaceAll(token, "[token]").slice(0, 200)}` };
}
