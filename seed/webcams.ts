/**
 * Lake Michigan cameras (docs/PORT-CAMERAS.md), from the owner's port_webcams.csv of 5 December 2026: the rows
 * already confirmed as the operator's own page, or NOAA's. Every one is a link for now: the NOAA rows point at
 * NOAA's station list until the address of each latest image is copied from NOAA's page, and the others wait for
 * the operator's written permission. Rows marked "page that links to it", "list page" or "aggregator" are not
 * loaded until someone opens the camera's own page.
 */
import type { OperatorType } from "../src/lib/webcams";

export interface SeedWebcam { port: string; name: string; operator: string; operator_type: OperatorType; view: string; url: string; embed_kind: "link"; sort: number; permission_note: string | null }

const NOAA = "https://www.glerl.noaa.gov/metdata/";
export const webcams: SeedWebcam[] = [
  { port: "St. Joseph", name: "Silver Beach and lighthouse", operator: "EarthCam", operator_type: "commercial", view: "Beach, pier and lighthouse", url: "https://www.earthcam.com/usa/michigan/stjoseph/lakemichigan/", embed_kind: "link", sort: 1, permission_note: null },
  { port: "South Haven", name: "NOAA South Haven webcam", operator: "NOAA GLERL", operator_type: "federal", view: "From the harbor entrance lighthouse. Pick South Haven on NOAA's page", url: NOAA, embed_kind: "link", sort: 1, permission_note: null },
  { port: "South Haven", name: "South Haven beach cams", operator: "City of South Haven", operator_type: "local", view: "South Beach, pier and lighthouse, with the beach flags", url: "https://southhaven.org/webcam", embed_kind: "link", sort: 2, permission_note: null },
  { port: "Holland", name: "MiHollandCAM, Holland State Park", operator: "City of Holland with NOAA, Michigan DNR and Park Township", operator_type: "local", view: "Channel, both piers, Big Red and the beach", url: "https://www.cityofholland.com/645/MIHollandCAM", embed_kind: "link", sort: 1, permission_note: null },
  { port: "Grand Haven", name: "Grand Haven pier and lighthouse", operator: "EarthCam with Surf Grand Haven", operator_type: "commercial", view: "Pier, lighthouse and beach", url: "https://www.earthcam.com/usa/michigan/grandhaven/lakemichigan/", embed_kind: "link", sort: 1, permission_note: null },
  { port: "Muskegon", name: "NOAA Muskegon webcams", operator: "NOAA GLERL", operator_type: "federal", view: "Channel entrance, pier light and beaches. Pick Muskegon on NOAA's page", url: NOAA, embed_kind: "link", sort: 1, permission_note: null },
  { port: "Muskegon", name: "Channel view from USS Silversides", operator: "City of Muskegon and the USS Silversides Museum", operator_type: "local", view: "Lighthouse and the channel to the lake", url: "https://muskegon-mi.gov/muskegon-weather", embed_kind: "link", sort: 2, permission_note: null },
];
