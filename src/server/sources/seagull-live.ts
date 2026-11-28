/**
 * Finding Seagull's stations instead of listing them. Checked against the live service on 2026-11-28:
 *
 * - `obs-dataset-summaries` lists every dataset with its platform name, position, NDBC id and status.
 * - `parameters` names each parameter id. It carries no unit, differing from the build spec; values
 *   follow the standard names' own units (kelvin, meters, meters per second, degrees).
 * - `obs-latest` gives the newest reading per parameter with a quality flag. The depth of a reading
 *   is on the parameter, not on the reading.
 *
 * A station's status on the list says only what its operator recorded. Whether it is reporting is
 * read from the time on its data.
 */
import type { SeagullMeta } from "../../../seed/stations";
import { fetchText } from "../fetcher";

const BASE = "https://seagull-cdn-api.glos.org/api/v3";

export interface LiveDataset { dataset_id: number; name: string; lat: number; lon: number; ndbc_id: string | null; platform_id: number | null; platform_type: string | null; collection_status: string | null }
export interface LiveParameter { id: number; name: string; depth_m: number | null }
export interface Latest {
  /** The newest reading of any known parameter, per dataset. */
  newest: Map<number, Date>;
  /** dataset/parameter/epoch-seconds of readings that failed quality control. */
  failed: Set<string>;
  /** Parameter ids in the response that the parameter list does not name. */
  unknown: number;
}

/** Lake Michigan and Green Bay, with the Straits. Loose on purpose: a station only matters within range of a port. */
export const inLakeMichigan = (lat: number, lon: number) => lat > 41.5 && lat < 46.2 && lon > -88.3 && lon < -84.7;

export function parseDatasets(json: string): LiveDataset[] {
  const out: LiveDataset[] = [];
  for (const d of JSON.parse(json) as Record<string, any>[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const lat = d.deployment_site?.latitude, lon = d.deployment_site?.longitude;
    if (d.public === false || typeof d.obs_dataset_id !== "number" || typeof lat !== "number" || typeof lon !== "number") continue;
    const platform = d.obs_dataset_platform_assignment?.platform;
    out.push({
      dataset_id: d.obs_dataset_id, name: String(d.platform_name ?? `Dataset ${d.obs_dataset_id}`).trim(), lat, lon,
      ndbc_id: d.ndbc_id ?? null, platform_id: d.obs_dataset_platform_assignment?.platform_id ?? null,
      platform_type: platform?.platform_type ?? null, collection_status: platform?.platform_event?.collection_status ?? null,
    });
  }
  return out;
}

/** Parameters by platform. */
export function parseParameters(json: string): Map<number, LiveParameter[]> {
  const out = new Map<number, LiveParameter[]>();
  for (const p of JSON.parse(json) as { parameter_id: number; platform_id: number; standard_name: string | null; depth: number | null }[]) {
    if (typeof p.parameter_id !== "number" || !p.standard_name) continue;
    out.set(p.platform_id, [...(out.get(p.platform_id) ?? []), { id: p.parameter_id, name: p.standard_name, depth_m: p.depth }]);
  }
  return out;
}

const WATER_TEMP = ["sea_water_temperature", "sea_surface_temperature"];

/** Which of a dataset's parameters is which measurement, in the shape the history reader takes. */
export function metaFor(dataset: LiveDataset, params: Map<number, LiveParameter[]>): SeagullMeta {
  const mine = [...(dataset.platform_id === null ? [] : params.get(dataset.platform_id) ?? [])].sort((a, b) => a.id - b.id);
  const first = (name: string) => mine.find((p) => p.name === name)?.id ?? null;
  // One sensor per depth, shallowest first. A depth above the surface is a mislabeled sensor and is left out.
  const byDepth = new Map<number, number>();
  for (const p of mine) if (WATER_TEMP.includes(p.name) && (p.depth_m ?? 0) >= 0 && !byDepth.has(p.depth_m ?? 0)) byDepth.set(p.depth_m ?? 0, p.id);
  const temps = [...byDepth.entries()].map(([depth_m, id]) => ({ depth_m, id })).sort((a, b) => a.depth_m - b.depth_m);
  return {
    dataset_id: dataset.dataset_id, ndbc_id: dataset.ndbc_id,
    params: {
      wind_dir: first("wind_from_direction"), wind_speed: first("wind_speed"), wave_height: first("sea_surface_wave_significant_height"),
      wave_period: first("sea_surface_wave_period_at_variance_spectral_density_maximum"), air_temp: first("air_temperature"),
      surface_temp: temps[0] && temps[0].depth_m <= 1 ? temps[0].id : null, temps,
    },
  };
}

/** QARTOD: 1 pass, 2 not evaluated, 3 suspect, 4 fail, 9 missing. Fail and missing are skipped. */
const FAILED = new Set([4, 9]);

export function parseLatest(json: string, known: Set<number>): Latest {
  const out: Latest = { newest: new Map(), failed: new Set(), unknown: 0 };
  for (const d of JSON.parse(json) as { obs_dataset_id: number; parameters: { parameter_id: number; observations: { timestamp: number; qartod: number | null }[] }[] }[]) {
    for (const p of d.parameters ?? []) {
      if (!known.has(p.parameter_id)) { out.unknown++; continue; }
      for (const o of p.observations ?? []) {
        if (typeof o.timestamp !== "number") continue;
        if (o.qartod !== null && FAILED.has(o.qartod)) { out.failed.add(`${d.obs_dataset_id}/${p.parameter_id}/${o.timestamp}`); continue; }
        const at = new Date(o.timestamp * 1000);
        if (!out.newest.has(d.obs_dataset_id) || at > out.newest.get(d.obs_dataset_id)!) out.newest.set(d.obs_dataset_id, at);
      }
    }
  }
  return out;
}

async function get(path: string, key: string): Promise<string> {
  const res = await fetchText(`${BASE}/${path}`, { key: `seagull/${key}`, timeoutMs: 60_000 });
  if (res.status !== 200) throw new Error(`Seagull ${path} answered ${res.status}`);
  return res.body;
}
export const fetchDatasets = async () => parseDatasets(await get("obs-dataset-summaries", "datasets"));
export const fetchParameters = async () => parseParameters(await get("parameters", "parameters"));
export const fetchLatest = async (known: Set<number>) => parseLatest(await get("obs-latest", "latest"), known);
