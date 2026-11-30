/**
 * Who may call a job route. Two ways in: the shared CRON_SECRET the host's scheduler sends, or
 * a token GitHub signed for one named workflow of this repository, run on main. The second needs
 * no secret stored anywhere.
 */
import { githubKeys, refuseGithubToken } from "./github-oidc";

/** The repository whose workflows may call the jobs. */
const REPOSITORY = process.env.LAKE_MODEL_REPOSITORY ?? "proutejp90/trolling-app";

export async function jobAllowed(request: Request, workflowFile: string): Promise<boolean> {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  if (!bearer) return false;
  const secret = process.env.CRON_SECRET;
  if (secret && bearer === secret) return true;
  try {
    const audience = [new URL(request.url).origin, process.env.URL].filter((a): a is string => Boolean(a));
    const refused = refuseGithubToken(bearer, await githubKeys(), { repository: REPOSITORY, workflowFile, audience, now: new Date() });
    if (refused) console.warn(`job token from ${workflowFile} refused:`, refused);
    return refused === null;
  } catch (err) {
    console.error(`could not check the token from ${workflowFile}`, err);
    return false;
  }
}
