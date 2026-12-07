# W1 ports and stations: for the owner to confirm

Build step 4 of `docs/LAKES-WALLEYE-SPEC.md`. Lake Huron and Lake Erie are still off, so none of these ports is shown to anyone and no job fetches for them.

## Ports

Every coordinate is copied from Michigan DNR's boat launch listing, "DNR State Sponsored Developed Boating Access Sites" (gis-midnr.opendata.arcgis.com, read 7 December 2026; the listing was last edited 25 April 2024). The point is the launch ramp. None is from memory. All twelve are unconfirmed: `ports.coords_confirmed_at` is empty until the owner checks each one, and `ports.coords_source` names the listing's site.

| Port | Basin | Latitude, longitude | DNR site | Nearest NDBC station | Check | Confirmed |
|---|---|---|---|---|---|---|
| Tawas | Outer Saginaw Bay | 44.2788, -83.4857 | A-35-013 East Tawas | TAWM4, 2 mi | [map](https://www.openstreetmap.org/?mlat=44.2788&mlon=-83.4857#map=15/44.2788/-83.4857) | no |
| Au Gres | Outer Saginaw Bay | 44.02681, -83.67924 | A-06-001 Au Gres River Mouth | 45163, 5 mi | [map](https://www.openstreetmap.org/?mlat=44.02681&mlon=-83.67924#map=15/44.02681/-83.67924) | no |
| Standish | Inner Saginaw Bay | 43.97668, -83.85637 | A-06-005 Pine River Mouth | 45163, 13 mi | [map](https://www.openstreetmap.org/?mlat=43.97668&mlon=-83.85637#map=15/43.97668/-83.85637) | no |
| Bay City | Inner Saginaw Bay | 43.64053, -83.85059 | A-09-008 Saginaw River Mouth | SBLM4, 13 mi | [map](https://www.openstreetmap.org/?mlat=43.64053&mlon=-83.85059#map=15/43.64053/-83.85059) | no |
| Quanicassee | Inner Saginaw Bay | 43.58468, -83.68082 | A-79-002 Quanicassee River | SBLM4, 16 mi | [map](https://www.openstreetmap.org/?mlat=43.58468&mlon=-83.68082#map=15/43.58468/-83.68082) | no |
| Sebewaing | Inner Saginaw Bay | 43.73411, -83.45795 | A-32-010 Sebewaing Municipal River | SBLM4, 14 mi | [map](https://www.openstreetmap.org/?mlat=43.73411&mlon=-83.45795#map=15/43.73411/-83.45795) | no |
| Caseville | Outer Saginaw Bay | 43.9433, -83.27482 | A-32-011 Caseville Dock | GSLM4, 14 mi | [map](https://www.openstreetmap.org/?mlat=43.9433&mlon=-83.27482#map=15/43.9433/-83.27482) | no |
| Port Austin | Outer Saginaw Bay | 44.0482, -82.99473 | A-32-012 Port Austin | KP58, 10 mi | [map](https://www.openstreetmap.org/?mlat=44.0482&mlon=-82.99473#map=15/44.0482/-82.99473) | no |
| Lake Erie Metropark | Western Lake Erie | 42.07992, -83.19434 | A-82-010 Lake Erie Metropark | THLO1, 18 mi | [map](https://www.openstreetmap.org/?mlat=42.07992&mlon=-83.19434#map=15/42.07992/-83.19434) | no |
| Sterling State Park | Western Lake Erie | 41.91942, -83.33534 | A-58-008 Bartnik in Sterling State Park | THLO1, 10 mi | [map](https://www.openstreetmap.org/?mlat=41.91942&mlon=-83.33534#map=15/41.91942/-83.33534) | no |
| Bolles Harbor | Western Lake Erie | 41.87339, -83.38128 | A-58-010 Bolles Harbor | THLO1, 10 mi | [map](https://www.openstreetmap.org/?mlat=41.87339&mlon=-83.38128#map=15/41.87339/-83.38128) | no |
| Luna Pier | Western Lake Erie | 41.80241, -83.44974 | A-58-012 City of Luna Pier | 45200, 7 mi | [map](https://www.openstreetmap.org/?mlat=41.80241&mlon=-83.44974#map=15/41.80241/-83.44974) | no |

### For the owner to settle

1. **Linwood is not in.** The spec lists it and the state listing has no launch by that name. The nearest listed launches are Coggins Road (A-09-004, 43.80298, -83.92645) and Pinconning (A-09-003). Say which to use, or give the launch you mean, and it is added.
2. **Standish** is not a launch name in the listing. The row uses the Pine River Mouth launch in Arenac County (A-06-005), which is my reading of the port meant. Confirm or correct.
3. **Tawas** uses the East Tawas launch (A-35-013). **Bay City** uses the Saginaw River Mouth launch, as the spec says.
4. **Inner and outer Saginaw Bay.** The spec names the two basins and does not say where the line is. The rows above put Standish, Bay City, Quanicassee and Sebewaing inner, and Tawas, Au Gres, Caseville and Port Austin outer (roughly the line from Point Lookout to Sand Point). Confirm or move any port.
5. **Order in the picker** is north to south down the west shore of the bay, then out the east shore to Port Austin; Lake Erie north to south.

To confirm a port, tell me and I set `coords_confirmed_at`; to correct one, give the coordinates or the launch.

## Stations

The NDBC stations from `seed/walleye/walleye_stations.csv` within 40 miles of one of the ports. Names and positions are NDBC's own station list, read 7 December 2026 (`scripts/build-walleye-stations.mts` rebuilds `seed/walleye/stations.ts`). Each port is linked to the stations on its own lake within 75 miles, nearest first, the rule Lake Michigan uses.

| NDBC id | Name | Lake | Latitude, longitude | Kind |
|---|---|---|---|---|
| 45165 | Toledo Water Intake Buoy, Oregon, OH | Erie | 41.704, -83.264 | buoy, out for winter |
| 45200 | Maumee Bay Buoy | Erie | 41.724, -83.37 | buoy, out for winter |
| 45201 | Erie Islands Buoy | Erie | 41.601, -82.781 | buoy, out for winter |
| 45202 | Port Clinton Buoy | Erie | 41.532, -82.941 | buoy, out for winter |
| SBIO1 | South Bass Island, OH | Erie | 41.629, -82.841 | fixed |
| THLO1 | Toledo Light No. 2 OH | Erie | 41.826, -83.194 | fixed |
| THRO1 | 9063085 - Toledo, OH | Erie | 41.694, -83.473 | fixed |
| TWCO1 | Toledo Crib, OH | Erie | 41.699, -83.259 | fixed |
| 45008 | SOUTH HURON - 43NM East of Oscoda, MI | Huron | 44.283, -82.416 | fixed |
| 45163 | Saginaw Bay Buoy, MI | Huron | 43.983, -83.6 | buoy, out for winter |
| GSLM4 | Gravelly Shoal Light, MI | Huron | 44.018, -83.537 | fixed |
| HRBM4 | 9075014 - Harbor Beach, MI | Huron | 43.846, -82.643 | fixed |
| KP58 | Port Hope, MI | Huron | 44.017, -82.8 | fixed |
| SBLM4 | Saginaw Bay Light #1, MI | Huron | 43.81, -83.72 | fixed |
| SPTM4 | Sturgeon Point Light, MI | Huron | 44.713, -83.273 | fixed |
| TAWM4 | Tawas Point, MI | Huron | 44.254, -83.449 | fixed |

Seagull's stations (Western Erie 2, 4 and 8, Little Cedar Point, Reno Beach and the rest of the file) are not seeded. The daily discovery job stores every Seagull station on a lake that is on and links it to that lake's ports within range, so they arrive the day a lake is turned on for testing.

Three of the file's rows had no position (Tawas Point, Maumee Bay Buoy, Toledo Crib); NDBC's list supplied them. No row of the file was missing from NDBC's list.

## Report places

The Michigan DNR's weekly report has no paragraph for most walleye ports. It writes about areas. `ports.report_places` lists, for each port, the paragraphs it reads after its own. The list came from reading 52 bulletins, September 2025 to November 2026.

| Port | Reads | Why |
|---|---|---|
| Standish | Tawas/Au Gres | In 44 bulletins; names Standish in 15 and the Pine River in 8 |
| Bay City | Lower Saginaw Bay | In 42 bulletins; names Bay City, Linwood, the Saginaw River and Spoils Island |
| Quanicassee, Sebewaing, Caseville | Eastern Saginaw Bay | In 42 bulletins; names Sebewaing in 18, Quanicassee in 12, Caseville in 7 |
| Michigan ports on Lake Erie | Lake Erie | In 37 bulletins |

A port's own paragraph comes first when there is one: Sebewaing had one in 5 bulletins, Quanicassee in 4, Caseville in 2. Tawas and Au Gres read "Tawas/Au Gres" as their own.

Not mapped: "Western Saginaw Bay" (2 bulletins), the "Lake Huron" paragraph, Monroe County, Wayne County, and Port Austin (its own paragraph in 5 bulletins, nothing else). Ohio ports have no source.

## Turning a lake on for testing

There is no admin screen for this yet. On the owner's word I set `lakes.active` and `lakes.admin_only` for Lake Huron or Lake Erie; from the next refresh the jobs fetch for its ports and a signed-in admin sees its tab. A walleye port still gets the salmon and trout questions and rules until steps 5 to 8.
