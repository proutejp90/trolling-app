// Netlify scheduled function: starts the GitHub lake-model job four times a day, 3 h 35 min after each NOAA run.
// GitHub's own schedule skips most runs; see src/server/jobs/lake-model-trigger.ts.
import { startLakeModel } from "../../src/server/jobs/lake-model-trigger";

export default async () => {
  const r = await startLakeModel(process.env, fetch);
  if (!r.ok) console.error("lake-model trigger:", r.message);
  return new Response(r.message, { status: r.status });
};

// Written out, not imported: Netlify reads the schedule from this file. A test keeps it equal to LAKE_MODEL_SCHEDULE.
export const config = { schedule: "35 3,9,15,21 * * *" };
