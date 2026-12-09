"""
NOAA lake model job: reads modeled water temperature off each port and over each lake, and posts it to the app.
It reads one model at a time: the lakes the app sends are grouped by the model that covers them.

The Lake Michigan and Huron Operational Forecast System (LMHOFS) writes one NetCDF file per
hour to NOAA's public archive on AWS. Checked 2026-11-28:

  https://noaa-nos-ofs-pds.s3.amazonaws.com/lmhofs/netcdf/YYYY/MM/DD/lmhofs.tCCz.YYYYMMDD.fields.{n|f}HHH.nc

The Lake Erie system (LEOFS) writes the same files under `leofs`, with the same names, runs, hours and
variables. Checked 2026-12-07: 6,106 nodes, 20 sigma layers, about 13 MB a file, on AWS about 2 h 35 min
after the run. The bucket has nothing under `hecwfs`, so Lake St. Clair has no model here.

  - Four runs a day, CC = 00, 06, 12, 18 (UTC). A run is complete on AWS about 3 h 15 min after CC.
  - nHHH is the nowcast (n000 to n006, the six hours up to CC); fHHH the forecast (f000 to f120).
  - Each LMHOFS file is about 188 MB: 90,806 nodes, 20 sigma layers, one time step.
  - `temp` is stored uncompressed, so the netCDF library can read a few nodes over HTTP byte
    ranges ("#mode=bytes") without downloading the file.

This is the one Python program in the repository. It holds no secret. On GitHub Actions it asks
GitHub for a short-lived signed token naming this repository and workflow, and the app accepts
that. (CRON_SECRET also works, for a run from anywhere else.) The app writes to the database.

Usage:
  python lake_model.py                      # newest complete run, post to SITE_URL
  python lake_model.py --dry-run --hours 0  # print what would be posted for the first forecast hour
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta, timezone

import numpy as np

BUCKET = "https://noaa-nos-ofs-pds.s3.amazonaws.com"
TARGETS_FT = {"near": 60, "mid": 120, "off": 200}
FT_PER_M = 3.28084
RUN_HOURS = (0, 6, 12, 18)
READY_AFTER = timedelta(hours=3, minutes=20)  # when a run's last file is on AWS
SOURCES = ("lmhofs", "leofs")  # the models this job can read; a lake naming another gets nothing
NEAR_MILES = 5.0  # how far from a port with no shore the job looks for its one sample point


# ---------- pure functions, tested without the network ----------

def file_url(run_at: datetime, kind: str, hour: int, source: str = "lmhofs") -> str:
    """kind is "n" for the nowcast or "f" for the forecast. source is the model's folder on the bucket."""
    return (f"{BUCKET}/{source}/netcdf/{run_at:%Y/%m/%d}/"
            f"{source}.t{run_at:%H}z.{run_at:%Y%m%d}.fields.{kind}{hour:03d}.nc")


def latest_run(now: datetime) -> datetime:
    """The newest run whose files should all be on AWS by `now`."""
    t = now - READY_AFTER
    hour = max(h for h in RUN_HOURS if h <= t.hour)
    return t.replace(hour=hour, minute=0, second=0, microsecond=0)


def valid_time(run_at: datetime, kind: str, hour: int) -> datetime:
    """n006 and f000 are both the run time; n000 is six hours before it."""
    return run_at + timedelta(hours=hour - 6 if kind == "n" else hour)


def layer_depths_m(siglay: np.ndarray, bottom_m: float, surface_m: float = 0.0) -> np.ndarray:
    """Sigma layers run 0 at the surface to -1 at the bottom. Depth is positive down, to the layer's middle."""
    return -np.asarray(siglay, dtype=float) * (bottom_m + surface_m)


def break_depth_m(depths: np.ndarray, temps: np.ndarray) -> float | None:
    """
    Depth of the steepest temperature drop, taken at the midpoint between the two layers.
    None when the water does not cool with depth anywhere (a mixed or inverted column).
    """
    depths, temps = np.asarray(depths, float), np.asarray(temps, float)
    if len(depths) < 2:
        return None
    drop = (temps[:-1] - temps[1:]) / np.diff(depths)  # degrees lost per metre, positive when cooling
    k = int(np.argmax(drop))
    return None if drop[k] <= 0 else float((depths[k] + depths[k + 1]) / 2)


def band_depth_m(depths: np.ndarray, temps: np.ndarray, band_top_c: float) -> float | None:
    """
    Depth where the profile first cools to the top of the preferred band, interpolated between layers.
    0 when the surface is already that cold. None when the water never gets that cold.
    """
    depths, temps = np.asarray(depths, float), np.asarray(temps, float)
    if temps[0] <= band_top_c:
        return 0.0
    for k in range(len(temps) - 1):
        if temps[k] > band_top_c >= temps[k + 1]:
            share = (temps[k] - band_top_c) / (temps[k] - temps[k + 1])
            return float(depths[k] + share * (depths[k + 1] - depths[k]))
    return None


def summarize(siglay: np.ndarray, temps_c: np.ndarray, bottom_m: float, band_top_c: float, surface_m: float = 0.0) -> dict:
    """One profile as the app stores it: depth and temperature pairs, the break and the band depth."""
    depths = layer_depths_m(siglay, bottom_m, surface_m)
    brk, band = break_depth_m(depths, temps_c), band_depth_m(depths, temps_c, band_top_c)
    return {
        "profile": [{"depth_m": round(float(d), 2), "temp_c": round(float(t), 2)} for d, t in zip(depths, temps_c)],
        "surface_temp_c": round(float(temps_c[0]), 2),
        "break_depth_m": None if brk is None else round(brk, 2),
        "band_depth_m": None if band is None else round(band, 2),
    }


def miles(lat_a: float, lon_a: float, lat_b, lon_b):
    """Flat-earth distance in statute miles. Good to a few yards over the distances used here."""
    dx = (np.asarray(lon_b) - lon_a) * math.cos(math.radians(lat_a)) * 69.17
    dy = (np.asarray(lat_b) - lat_a) * 69.05
    return np.sqrt(dx * dx + dy * dy)


def side_of(line: list, lat_at: float, lon_at: float, lat, lon) -> np.ndarray:
    """
    Which side of a line each point is on: +1 left of its nearest stretch, -1 right of it, walking the line in
    the order given. The line is [lon, lat] pairs. Flat miles around lat_at, lon_at, which is all a few miles need.
    """
    k = math.cos(math.radians(lat_at)) * 69.17
    px, py = (np.atleast_1d(np.asarray(lon, dtype=float)) - lon_at) * k, (np.atleast_1d(np.asarray(lat, dtype=float)) - lat_at) * 69.05
    best, cross = np.full(px.shape, np.inf), np.zeros(px.shape)
    for (lon_a, lat_a), (lon_b, lat_b) in zip(line[:-1], line[1:]):
        ax, ay, bx, by = (lon_a - lon_at) * k, (lat_a - lat_at) * 69.05, (lon_b - lon_at) * k, (lat_b - lat_at) * 69.05
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = np.zeros(px.shape) if length == 0 else np.clip(((px - ax) * dx + (py - ay) * dy) / length, 0.0, 1.0)
        gap = np.hypot(px - (ax + t * dx), py - (ay + t * dy))
        nearer = gap < best
        best = np.where(nearer, gap, best)
        cross = np.where(nearer, dx * (py - ay) - dy * (px - ax), cross)
    return np.where(cross > 0, 1, -1)


def sample_points(port: dict, lat: np.ndarray, lon: np.ndarray, h: np.ndarray, max_miles: float = 40.0, border: list | None = None) -> list[dict]:
    """
    Three grid nodes on a line straight offshore from the port, over about 60, 120 and 200 ft of water.
    Offshore is west from the east shore and east from the west shore. For each target the walk stops at
    the first node at least that deep and takes it, or the node before it when that one is closer in depth.
    A port that names no shore (the walleye ports, on bays and basins where offshore is not east or west and
    the water never reaches those depths) gets one point instead: see near_point.
    """
    if port.get("shore") not in ("east", "west"):
        return near_point(port, lat, lon, h, border=border)
    toward = -1.0 if port["shore"] == "east" else 1.0
    per_mile = 1.0 / (math.cos(math.radians(port["lat"])) * 69.17)
    line: list[int] = []
    for step in range(int(max_miles * 10) + 1):
        there = port["lon"] + toward * step * 0.1 * per_mile
        gap = miles(port["lat"], there, lat, lon)
        node = int(gap.argmin())
        if gap[node] < 1.0 and (not line or line[-1] != node):
            line.append(node)
    points = []
    for label, target_ft in TARGETS_FT.items():
        target_m = target_ft / FT_PER_M
        for i, node in enumerate(line):
            if h[node] >= target_m:
                before = line[i - 1] if i else node
                best = before if abs(h[before] - target_m) < abs(h[node] - target_m) else node
                points.append({
                    "port_id": port["id"], "label": label, "node_index": best,
                    "lat": round(float(lat[best]), 5), "lon": round(float(lon[best]), 5), "bottom_depth_m": round(float(h[best]), 2),
                })
                break
    return points


def near_point(port: dict, lat: np.ndarray, lon: np.ndarray, h: np.ndarray, max_miles: float = NEAR_MILES, border: list | None = None) -> list[dict]:
    """
    One point, labeled "near", for a port with no shore: the deepest grid node within max_miles of the port,
    so the point is out on the water and not in the harbor or the river mouth. Nothing when the model has no
    node that close. With the Ontario line given, only nodes on the port's own side of it count: the National
    Weather Service forecasts no waves for a point across the line, and the port's anglers fish their own side.
    """
    gap = miles(port["lat"], port["lon"], lat, lon)
    close = np.nonzero(gap <= max_miles)[0]
    if border and len(border) > 1 and len(close):
        home = side_of(border, port["lat"], port["lon"], port["lat"], port["lon"])[0]
        close = close[side_of(border, port["lat"], port["lon"], np.asarray(lat)[close], np.asarray(lon)[close]) == home]
    if not len(close):
        return []
    best = int(close[np.argmax(np.asarray(h)[close])])
    return [{
        "port_id": port["id"], "label": "near", "node_index": best,
        "lat": round(float(lat[best]), 5), "lon": round(float(lon[best]), 5), "bottom_depth_m": round(float(h[best]), 2),
    }]


def lakes_by_source(setup: dict) -> dict[str, list[dict]]:
    """
    The lakes the app sent, grouped by the model that covers them, in the order sent. A lake whose model this
    job cannot read is left out. With no lakes sent (an older app), Lake Michigan alone, read from LMHOFS.
    """
    lakes = setup.get("lakes")
    if not lakes:
        return {"lmhofs": [{"id": "michigan", "model_source": "lmhofs", "lat": list(MICHIGAN["lat"]), "lon": list(MICHIGAN["lon"])}]}
    out: dict[str, list[dict]] = {}
    for lake in lakes:
        if lake.get("model_source") in SOURCES:
            out.setdefault(lake["model_source"], []).append(lake)
    return out


def ports_on(setup: dict, lakes: list[dict]) -> list[dict]:
    """The ports on the lakes given. A port that names no lake is on Lake Michigan."""
    ids = {lake["id"] for lake in lakes}
    return [p for p in setup["ports"] if p.get("lake", "michigan") in ids]


# ---------- the surface grid ----------

# Lake Michigan, Green Bay included. LMHOFS also covers Lake Huron, east of the Straits of Mackinac (about 84.75 W).
# The app's lakes table holds these bounds and sends them with the ports; this copy is used only when it sends none.
MICHIGAN = {"lat": (41.5, 46.2), "lon": (-88.2, -84.75)}


def lake_bounds(setup: dict, lake_id: str = "michigan") -> dict:
    """The lake's box as the app sent it, or Lake Michigan's own when the app sent none."""
    for lake in setup.get("lakes") or []:
        if lake.get("id") == lake_id:
            return {"lat": tuple(lake["lat"]), "lon": tuple(lake["lon"])}
    return MICHIGAN
CELL_DEG = 0.05  # about 3.5 by 2.5 miles: some 2,000 cells over the lake


def node_breaks(siglay: np.ndarray, h: np.ndarray, zeta: np.ndarray, temps_c: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    The break at every node at once, by the same rule as one profile (break_depth_m): the midpoint of the steepest
    cooling step, NaN where the column never cools. Also how much each column cools top to bottom, in °C, so the
    app can call a column that barely cools "mixed", as it does for a port's own profile.
    Arrays are layers by nodes.
    """
    depths = -np.asarray(siglay, float) * (np.asarray(h, float) + np.asarray(zeta, float))[None, :]
    temps = np.asarray(temps_c, float)
    drop = (temps[:-1] - temps[1:]) / np.diff(depths, axis=0)
    k = np.nanargmax(np.where(np.isfinite(drop), drop, -np.inf), axis=0)
    cols = np.arange(temps.shape[1])
    best = drop[k, cols]
    brk = np.where(best > 0, (depths[k, cols] + depths[k + 1, cols]) / 2, np.nan)
    return brk, np.nanmax(temps, axis=0) - np.nanmin(temps, axis=0)


def surface_grid(lat: np.ndarray, lon: np.ndarray, temps_c: np.ndarray, cell_deg: float = CELL_DEG,
                 breaks_m: np.ndarray | None = None, cooling_c: np.ndarray | None = None, bounds: dict | None = None) -> list[list]:
    """
    The surface temperature over one lake (Lake Michigan unless bounds says otherwise), averaged into square cells of cell_deg. Each cell is
    [its centre's latitude, its centre's longitude, °C], rounded for a small upload; with breaks given, also the
    cell's average break in metres (None when no node in it has one) and its average top-to-bottom cooling in °C.
    Nodes outside the box and missing values are left out.
    """
    box = bounds or MICHIGAN
    lat, lon, temps_c = np.asarray(lat, float), np.asarray(lon, float), np.asarray(temps_c, float)
    # The box's north and east edges are left out, so a node on them can't make a cell whose centre is outside it.
    keep = (lat >= box["lat"][0]) & (lat < box["lat"][1]) & (lon >= box["lon"][0]) & (lon < box["lon"][1]) & np.isfinite(temps_c)
    idx = np.nonzero(keep)[0]
    rows = np.floor(lat[idx] / cell_deg + 1e-9).astype(int)
    cols = np.floor(lon[idx] / cell_deg + 1e-9).astype(int)
    acc: dict[tuple[int, int], list[float]] = {}
    for n, r, c in zip(idx, rows, cols):
        a = acc.setdefault((int(r), int(c)), [0.0, 0, 0.0, 0, 0.0, 0])
        a[0] += float(temps_c[n]); a[1] += 1
        if breaks_m is not None and np.isfinite(breaks_m[n]):
            a[2] += float(breaks_m[n]); a[3] += 1
        if cooling_c is not None and np.isfinite(cooling_c[n]):
            a[4] += float(cooling_c[n]); a[5] += 1
    out = []
    for (r, c), a in sorted(acc.items()):
        cell = [round((r + 0.5) * cell_deg, 4), round((c + 0.5) * cell_deg, 4), round(a[0] / a[1], 2)]
        if breaks_m is not None:
            cell += [round(a[2] / a[3], 1) if a[3] else None, round(a[4] / a[5], 2) if a[5] else None]
        out.append(cell)
    return out


def read_column(url: str) -> tuple[np.ndarray, np.ndarray] | None:
    """Temperature at every layer and node (layers by nodes), and surface height at every node: two contiguous slices."""
    import netCDF4

    def read():
        with netCDF4.Dataset(url + "#mode=bytes") as d:
            return d["temp"][0, :, :].data.astype(float), d["zeta"][0, :].data.astype(float)
    try:
        return again(read, (RuntimeError,))
    except OSError:
        return None


# ---------- reading files and posting ----------

# One bad moment should not cost the app its model until the next run: a file NOAA is still writing reads as
# damaged, and the app can be briefly unable to save. Each is tried again a few times, a little longer apart.
RETRY_TRIES = 3
RETRY_WAIT_S = 20


def again(step, errors: tuple, tries: int = RETRY_TRIES, wait_s: float | None = None, sleep=time.sleep, when=lambda err: True):
    """Runs a step, trying again after one of the errors listed. The last error is raised."""
    wait_s = RETRY_WAIT_S if wait_s is None else wait_s
    for attempt in range(1, tries + 1):
        try:
            return step()
        except errors as err:
            if attempt == tries or not when(err):
                raise
            print(f"try {attempt} of {tries} failed ({err}); trying again", file=sys.stderr)
            sleep(wait_s * attempt)


def worth_retrying(err: Exception) -> bool:
    """A failure of the app or the network may pass. A refusal (bad token, bad request) will not."""
    return err.code >= 500 if isinstance(err, urllib.error.HTTPError) else True

def read_grid(url: str):
    import netCDF4

    def read():
        with netCDF4.Dataset(url + "#mode=bytes") as d:
            lon = d["lon"][:].data.astype(float)
            return d["lat"][:].data.astype(float), np.where(lon > 180, lon - 360, lon), d["h"][:].data.astype(float), d["siglay"][:].data.astype(float)
    return again(read, (RuntimeError,))


def read_temps(url: str, nodes: list[int]) -> tuple[np.ndarray, np.ndarray] | None:
    """Temperature (layers by nodes) and surface height at the nodes, or None when the file is not there."""
    import netCDF4
    order = sorted(set(nodes))

    def read():
        with netCDF4.Dataset(url + "#mode=bytes") as d:
            return d["temp"][0, :, order].data.astype(float), d["zeta"][0, order].data.astype(float)
    try:
        # A file that is there but reads as damaged is tried again. A file that is not there is simply missing.
        temp, zeta = again(read, (RuntimeError,))
    except OSError:
        return None
    at = {n: i for i, n in enumerate(order)}
    pick = [at[n] for n in nodes]
    return temp[:, pick], zeta[pick]


def read_step(job: tuple) -> list[dict] | None:
    """One file: every sample point's profile at that hour. Runs in its own process."""
    run_iso, kind, hr, points, columns, band_top_c, source = job
    run_at = datetime.fromisoformat(run_iso)
    got = read_temps(file_url(run_at, kind, hr, source), [p["node_index"] for p in points])
    if got is None:
        return None
    temps, zeta = got
    when = valid_time(run_at, kind, hr).strftime("%Y-%m-%dT%H:%M:%SZ")
    return [{"port_id": p["port_id"], "label": p["label"], "valid_at": when, "is_forecast": kind == "f" and hr > 0,
             **summarize(np.array(columns[i]), temps[:, i], p["bottom_depth_m"], band_top_c, float(zeta[i]))}
            for i, p in enumerate(points)]


def credential(site: str) -> str | None:
    """CRON_SECRET when it is set; otherwise a token from GitHub, good for a few minutes, so it is asked for per call."""
    secret = os.environ.get("CRON_SECRET")
    if secret:
        return secret
    url, bearer = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL"), os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
    if not url or not bearer:
        return None
    req = urllib.request.Request(f"{url}&audience={urllib.parse.quote(site, safe='')}", headers={"authorization": f"bearer {bearer}"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.loads(res.read())["value"]


def call(site: str, method: str, body: dict | None = None) -> dict:
    data = None if body is None else json.dumps(body).encode()

    def send():
        # A fresh token each try: GitHub's lasts only a few minutes.
        req = urllib.request.Request(f"{site}/api/jobs/model", data=data, method=method,
                                     headers={"authorization": f"Bearer {credential(site)}", "content-type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as res:
            return json.loads(res.read())
    # Storing the same profiles twice changes nothing, so a retry is safe.
    return again(send, (urllib.error.URLError, TimeoutError), when=worth_retrying)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="print the first batch and post nothing")
    parser.add_argument("--hours", type=int, default=120, help="last forecast hour to read (0 to 120)")
    parser.add_argument("--ports", help="JSON file of ports to use in a dry run, in place of the app's list")
    args = parser.parse_args()

    site = os.environ.get("SITE_URL", "").rstrip("/")
    if args.ports:
        setup = json.load(open(args.ports))
    elif site and credential(site):
        setup = call(site, "GET")
    else:
        print("SITE_URL is not set, or there is neither a GitHub token nor CRON_SECRET. Nothing to do.", file=sys.stderr)
        return 0 if not args.dry_run else 1
    band_top_c = (setup["temp_band_top_f"] - 32) * 5 / 9

    run_at = latest_run(datetime.now(timezone.utc))
    # One model at a time. A model that fails costs its own lakes this run and no other's.
    failed = []
    for source, lakes in lakes_by_source(setup).items():
        try:
            if not read_source(site, setup, source, lakes, run_at, band_top_c, args):
                failed.append(source)
        except Exception as err:  # noqa: BLE001 - the next model still gets its turn
            print(f"{source} failed: {err}", file=sys.stderr)
            failed.append(source)
    return 1 if failed else 0


def read_source(site: str, setup: dict, source: str, lakes: list[dict], run_at: datetime, band_top_c: float, args) -> bool:
    """One model: the sample points off its lakes' ports, their profiles, then each lake's surface grid. False when it read nothing."""
    lat, lon, h, siglay = read_grid(file_url(run_at, "f", 0, source))
    ports = ports_on(setup, lakes)
    points = [p for port in ports for p in sample_points(port, lat, lon, h, border=setup.get("ontario_line"))]
    print(f"{source} run {run_at:%Y-%m-%d %H}Z, {len(ports)} ports, {len(points)} points", file=sys.stderr)
    run = run_at.strftime("%Y-%m-%dT%H:%M:%SZ")

    if points:
        # The six nowcast hours before the run, then the forecast. n006 is the same moment as f000, so it is left out.
        steps = [("n", hr) for hr in range(0, 6)] + [("f", hr) for hr in range(0, args.hours + 1)]

        # The netCDF library is not safe across threads, so each file is read in its own process.
        columns = [siglay[:, p["node_index"]].tolist() for p in points]
        jobs = [(run_at.isoformat(), kind, hr, points, columns, band_top_c, source) for kind, hr in steps]
        with ProcessPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(read_step, jobs))
        missing = [f"{k}{hr:03d}" for (k, hr), r in zip(steps, results) if r is None]
        profiles = [row for r in results if r for row in r]
        if missing:
            print(f"{source} missing files: {', '.join(missing)}", file=sys.stderr)
        if not profiles:
            print(f"No {source} profiles read. The run may not be on AWS yet.", file=sys.stderr)
            return False

        if args.dry_run:
            print(json.dumps({"source": source, "run_at": run, "points": points, "profiles": profiles[: len(points)]}, indent=1))
            return True
        batch = len(points) * 24  # a day of hours per request keeps each body small
        stored = 0
        for i in range(0, len(profiles), batch):
            stored += call(site, "POST", {"run_at": run, "points": points if i == 0 else [], "profiles": profiles[i:i + batch]})["profiles"]
        print(f"{source} stored {stored} profiles", file=sys.stderr)
    elif args.dry_run:
        return True

    # The lake map's layers: surface temperature and the break, at the run's own hour (f000), every node in each lake's box.
    column = read_column(file_url(run_at, "f", 0, source))
    if column is not None:
        temps, zeta = column
        breaks, cooling = node_breaks(siglay, h, zeta, temps)
        for lake in lakes:
            cells = surface_grid(lat, lon, temps[0], breaks_m=breaks, cooling_c=cooling, bounds=lake_bounds(setup, lake["id"]))
            if not cells:
                continue
            call(site, "POST", {"run_at": run, "points": [], "profiles": [], "surface": {"lake": lake["id"], "valid_at": run, "cell_deg": CELL_DEG, "cells": cells}})
            print(f"stored a grid of {len(cells)} cells for {lake['id']}", file=sys.stderr)
    return True


if __name__ == "__main__":
    sys.exit(main())
