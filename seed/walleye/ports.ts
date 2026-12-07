/**
 * W1 ports: Saginaw Bay and Michigan's Lake Erie waters (docs/LAKES-WALLEYE-SPEC.md, sections 1 and 3).
 *
 * Every coordinate is copied from Michigan DNR's own boat launch listing, "DNR State Sponsored Developed Boating
 * Access Sites" (gis-midnr.opendata.arcgis.com, read 2026-12-07; the listing's last edit is 2024-04-25). `site` is the
 * listing's id for the launch and `site_name` its name there. Nothing here is from memory. Each port stays
 * unconfirmed (`coords_confirmed_at` is null) until the owner checks it.
 *
 * Linwood is on the spec's list and is not here: the listing has no launch by that name. See docs/W1-PORTS.md.
 */
export interface WalleyePortSeed {
  name: string; state: "MI"; lake: "huron" | "erie"; basin: "saginaw_inner" | "saginaw_outer" | "erie_west";
  lat: number; lon: number; site: string; site_name: string; note?: string;
  /** The DNR weekly report's place names that cover this port, beyond a paragraph under the port's own name. */
  report_places: string[];
}

/** Michigan's Lake Erie water gets one paragraph in the DNR report. */
const ERIE = ["Lake Erie"];
/** Which area paragraph covers each Saginaw Bay port, from the launches each one named across 52 reports (docs/W1-PORTS.md). */
const REPORT_PLACES: Record<string, string[]> = {
  Standish: ["Tawas/Au Gres"], "Bay City": ["Lower Saginaw Bay"], Quanicassee: ["Eastern Saginaw Bay"], Sebewaing: ["Eastern Saginaw Bay"], Caseville: ["Eastern Saginaw Bay"],
};

const port = (name: string, lake: WalleyePortSeed["lake"], basin: WalleyePortSeed["basin"], lat: number, lon: number, site: string, site_name: string, note?: string): WalleyePortSeed =>
  ({ name, state: "MI", lake, basin, lat, lon, site, site_name, report_places: lake === "erie" ? ERIE : REPORT_PLACES[name] ?? [], ...(note ? { note } : {}) });

export const walleyePorts: WalleyePortSeed[] = [
  // Saginaw Bay, north to south down the west shore, then the east shore out to Port Austin.
  port("Tawas", "huron", "saginaw_outer", 44.2788, -83.4857, "A-35-013", "East Tawas"),
  port("Au Gres", "huron", "saginaw_outer", 44.02681, -83.67924, "A-06-001", "Au Gres River Mouth"),
  port("Standish", "huron", "saginaw_inner", 43.97668, -83.85637, "A-06-005", "Pine River Mouth", "The listing has no launch named Standish; this is the Arenac County launch at the Pine River mouth. The owner to confirm it is the one meant."),
  port("Bay City", "huron", "saginaw_inner", 43.64053, -83.85059, "A-09-008", "Saginaw River Mouth"),
  port("Quanicassee", "huron", "saginaw_inner", 43.58468, -83.68082, "A-79-002", "Quanicassee River"),
  port("Sebewaing", "huron", "saginaw_inner", 43.73411, -83.45795, "A-32-010", "Sebewaing Municipal River"),
  port("Caseville", "huron", "saginaw_outer", 43.9433, -83.27482, "A-32-011", "Caseville Dock"),
  port("Port Austin", "huron", "saginaw_outer", 44.0482, -82.99473, "A-32-012", "Port Austin"),
  // Michigan's Lake Erie waters, north to south.
  port("Lake Erie Metropark", "erie", "erie_west", 42.07992, -83.19434, "A-82-010", "Lake Erie Metropark"),
  port("Sterling State Park", "erie", "erie_west", 41.91942, -83.33534, "A-58-008", "Bartnik in Sterling State Park", "Monroe."),
  port("Bolles Harbor", "erie", "erie_west", 41.87339, -83.38128, "A-58-010", "Bolles Harbor"),
  port("Luna Pier", "erie", "erie_west", 41.80241, -83.44974, "A-58-012", "City of Luna Pier"),
];
