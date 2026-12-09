"""Tests for the lake model job. No network: the sample file is three real nodes cut from one NOAA run."""
from datetime import datetime, timezone
from pathlib import Path

import netCDF4
import numpy as np
import pytest

import lake_model as lm

SAMPLE = Path(__file__).resolve().parents[2] / "fixtures" / "lmhofs" / "muskegon-3-nodes.20261128.t12z.f000.nc"
utc = lambda *a: datetime(*a, tzinfo=timezone.utc)  # noqa: E731


def test_file_names_follow_noaas_pattern():
    run = utc(2026, 11, 28, 12)
    assert lm.file_url(run, "f", 3) == "https://noaa-nos-ofs-pds.s3.amazonaws.com/lmhofs/netcdf/2026/11/28/lmhofs.t12z.20261128.fields.f003.nc"
    assert lm.file_url(run, "n", 0).endswith("lmhofs.t12z.20261128.fields.n000.nc")


def test_latest_run_waits_for_the_files_to_reach_aws():
    assert lm.latest_run(utc(2026, 11, 28, 15, 19)) == utc(2026, 11, 28, 6)   # the 12Z run is not all there yet
    assert lm.latest_run(utc(2026, 11, 28, 15, 20)) == utc(2026, 11, 28, 12)
    assert lm.latest_run(utc(2026, 11, 28, 2, 0)) == utc(2026, 11, 27, 18)    # back across midnight


def test_valid_times():
    run = utc(2026, 11, 28, 12)
    assert lm.valid_time(run, "f", 0) == run
    assert lm.valid_time(run, "f", 120) == utc(2026, 12, 3, 12)
    assert lm.valid_time(run, "n", 0) == utc(2026, 11, 28, 6)
    assert lm.valid_time(run, "n", 6) == run


def test_layer_depths_use_the_bottom_depth_at_the_node():
    siglay = np.array([-0.025, -0.075, -0.975])
    assert lm.layer_depths_m(siglay, 60.0).tolist() == pytest.approx([1.5, 4.5, 58.5])
    assert lm.layer_depths_m(siglay, 60.0, surface_m=0.4).tolist() == pytest.approx([1.51, 4.53, 58.89])


def test_break_is_the_steepest_drop():
    depths = np.array([2.0, 6.0, 10.0, 14.0, 18.0])
    assert lm.break_depth_m(depths, np.array([20.0, 19.5, 14.0, 12.5, 12.0])) == 8.0   # between 6 m and 10 m
    assert lm.break_depth_m(depths, np.array([10.0, 10.0, 10.0, 10.0, 10.0])) is None  # mixed
    assert lm.break_depth_m(depths, np.array([4.0, 4.2, 4.5, 4.6, 4.8])) is None       # warmer with depth, as under ice
    assert lm.break_depth_m(np.array([2.0]), np.array([10.0])) is None


def test_band_depth_is_interpolated_between_layers():
    depths = np.array([2.0, 6.0, 10.0, 14.0])
    temps = np.array([20.0, 16.0, 12.0, 8.0])
    assert lm.band_depth_m(depths, temps, 14.0) == pytest.approx(8.0)    # halfway between 16 and 12
    assert lm.band_depth_m(depths, temps, 16.0) == pytest.approx(6.0)    # exactly at a layer
    assert lm.band_depth_m(depths, temps, 25.0) == 0.0                   # the surface is already that cold
    assert lm.band_depth_m(depths, temps, 5.0) is None                   # it never gets that cold


def test_g29_sample_file_gives_the_expected_profile_and_break():
    """G29: a saved NetCDF sample for one node returns the expected depth and temperature pairs and break depth."""
    with netCDF4.Dataset(SAMPLE) as d:
        h, siglay, temp = d["h"][:].data, d["siglay"][:].data, d["temp"][0].data
    off = lm.summarize(siglay[:, 2], temp[:, 2], float(h[2]), band_top_c=(55 - 32) * 5 / 9)
    assert len(off["profile"]) == 20
    assert float(h[2]) == pytest.approx(61.08, abs=0.01)                    # about 200 ft of water
    assert off["profile"][0] == {"depth_m": 1.53, "temp_c": 9.63}
    assert off["profile"][-1] == {"depth_m": 59.55, "temp_c": 5.56}
    depths = [p["depth_m"] for p in off["profile"]]
    assert depths == sorted(depths)
    assert off["surface_temp_c"] == 9.63
    # Late November: the whole column is under 55 F, so the band starts at the surface, and the
    # steepest drop is deep, about 130 ft down.
    assert off["band_depth_m"] == 0.0
    assert off["break_depth_m"] == 39.7
    # The near and mid nodes, over about 62 and 125 ft of water.
    near = lm.summarize(siglay[:, 0], temp[:, 0], float(h[0]), band_top_c=(55 - 32) * 5 / 9)
    mid = lm.summarize(siglay[:, 1], temp[:, 1], float(h[1]), band_top_c=(55 - 32) * 5 / 9)
    assert (near["break_depth_m"], mid["break_depth_m"]) == (13.14, 24.74)


def test_sample_points_walk_straight_offshore():
    # A made-up shelf running west from the port: one node every half mile, a foot deeper every tenth of a mile.
    port = {"id": "p", "lat": 43.0, "lon": -86.0, "shore": "east"}
    per_mile = 1 / (np.cos(np.radians(43.0)) * 69.17)
    out = np.arange(0, 30, 0.5)
    lat, lon, h = np.full(out.size, 43.0), -86.0 - out * per_mile, (out * 10) / lm.FT_PER_M
    points = lm.sample_points(port, lat, lon, h)
    assert [p["label"] for p in points] == ["near", "mid", "off"]
    assert [round(p["bottom_depth_m"] * lm.FT_PER_M) for p in points] == [60, 120, 200]
    assert all(p["lon"] < port["lon"] for p in points)
    # From the west shore the walk goes east.
    west = lm.sample_points({**port, "shore": "west"}, lat, -86.0 + out * per_mile, h)
    assert all(p["lon"] > port["lon"] for p in west)
    # Water that never gets deep enough gives no point for that depth.
    assert [p["label"] for p in lm.sample_points(port, lat, lon, np.minimum(h, 30))] == ["near"]


# ---------- trying again ----------

def test_a_step_that_fails_is_tried_again_and_its_answer_used():
    calls, waits = [], []
    def flaky():
        calls.append(1)
        if len(calls) < 3:
            raise RuntimeError("NetCDF: HDF error")
        return "read"
    assert lm.again(flaky, (RuntimeError,), tries=3, wait_s=5, sleep=waits.append) == "read"
    assert len(calls) == 3
    assert waits == [5, 10]  # a little longer each time


def test_after_the_last_try_the_error_is_raised():
    def broken():
        raise RuntimeError("NetCDF: HDF error")
    with pytest.raises(RuntimeError):
        lm.again(broken, (RuntimeError,), tries=3, wait_s=0, sleep=lambda s: None)


def test_an_error_that_is_not_listed_is_not_retried():
    calls = []
    def missing():
        calls.append(1)
        raise OSError("no such file")
    with pytest.raises(OSError):
        lm.again(missing, (RuntimeError,), tries=3, wait_s=0, sleep=lambda s: None)
    assert len(calls) == 1


def test_a_refused_upload_is_retried_only_when_the_app_itself_failed():
    import urllib.error
    def http(code):
        return urllib.error.HTTPError("https://example.test/api/jobs/model", code, "x", None, None)
    assert lm.worth_retrying(http(500)) and lm.worth_retrying(http(502)) and lm.worth_retrying(http(503))
    assert lm.worth_retrying(urllib.error.URLError("timed out")) and lm.worth_retrying(TimeoutError())
    # The app said no for a reason of its own: asking again changes nothing.
    assert not lm.worth_retrying(http(401)) and not lm.worth_retrying(http(400)) and not lm.worth_retrying(http(404))


def test_a_damaged_file_is_read_again(monkeypatch):
    tries, real = [], netCDF4.Dataset
    class Damaged:
        def __init__(self, url):
            tries.append(url)
            if len(tries) < 2:
                raise RuntimeError("NetCDF: HDF error")
            self.d = real(SAMPLE)
        def __enter__(self): return self.d
        def __exit__(self, *a): self.d.close()
    monkeypatch.setattr(netCDF4, "Dataset", Damaged)
    monkeypatch.setattr(lm, "RETRY_WAIT_S", 0)
    got = lm.read_temps("https://example.test/x.nc", [0, 1, 2])
    assert got is not None and len(tries) == 2
    assert got[0].shape[1] == 3


# ---------- the surface grid (docs/PORT-MAP-REPORTS.md, 3.1: the water filled by surface temperature) ----------

def test_surface_grid_averages_nodes_into_cells_and_keeps_lake_michigan_only():
    lat = np.array([43.21, 43.24, 43.26, 45.0, 45.5])
    lon = np.array([-86.71, -86.74, -86.74, -82.5, -84.0])   # the last two are in Lake Huron
    temps = np.array([10.0, 12.0, 14.0, 5.0, 6.0])
    cells = lm.surface_grid(lat, lon, temps, cell_deg=0.05)
    # 43.21 and 43.24 share a cell; 43.26 is the next one up. Huron's nodes are left out.
    assert cells == [[43.225, -86.725, 11.0], [43.275, -86.725, 14.0]]


def test_surface_grid_keeps_the_box_it_is_given():
    # The bounds come from the app's lakes table (docs/LAKES-WALLEYE-SPEC.md, section 2). Given Lake Huron's, the
    # same nodes give Huron's cells and none of Lake Michigan's.
    lat = np.array([43.21, 45.0, 45.5])
    lon = np.array([-86.71, -82.5, -84.0])
    temps = np.array([10.0, 5.0, 6.0])
    huron = {"lat": (43.0, 46.4), "lon": (-84.75, -79.6)}
    assert lm.surface_grid(lat, lon, temps, cell_deg=0.05, bounds=huron) == [[45.025, -82.475, 5.0], [45.525, -83.975, 6.0]]


def test_lake_bounds_come_from_the_app_and_fall_back_to_lake_michigan():
    setup = {"lakes": [{"id": "michigan", "model_source": "lmhofs", "lat": [41.0, 46.0], "lon": [-88.0, -85.0]}]}
    assert lm.lake_bounds(setup) == {"lat": (41.0, 46.0), "lon": (-88.0, -85.0)}
    # An app that has not been updated sends no lakes.
    assert lm.lake_bounds({"ports": []}) == lm.MICHIGAN
    assert lm.lake_bounds({"lakes": []}) == lm.MICHIGAN


def test_surface_grid_skips_missing_values():
    lat = np.array([43.21, 43.22])
    lon = np.array([-86.71, -86.71])
    temps = np.array([np.nan, 12.0])
    assert lm.surface_grid(lat, lon, temps, cell_deg=0.05) == [[43.225, -86.725, 12.0]]


def test_surface_grid_on_the_real_sample_nodes():
    with netCDF4.Dataset(SAMPLE) as d:
        lat, lon = d["lat"][:].data.astype(float), d["lon"][:].data.astype(float)
        lon = np.where(lon > 180, lon - 360, lon)
        surface = d["temp"][0, 0, :].data.astype(float)
    cells = lm.surface_grid(lat, lon, surface)
    assert 1 <= len(cells) <= 3
    assert all(41.5 < c[0] < 46.2 and -88.2 < c[1] < -84.75 and -1 < c[2] < 35 for c in cells)


# ---------- the break over the whole lake (a layer of the lake map) ----------

def test_breaks_for_every_node_at_once_match_the_one_profile_rule():
    siglay = np.array([[-0.05, -0.05], [-0.35, -0.35], [-0.65, -0.65], [-0.95, -0.95]])
    h = np.array([40.0, 40.0])                       # metres of water at each node
    temps = np.array([[20.0, 8.0], [19.5, 8.0], [10.0, 7.9], [9.0, 7.9]])   # node 1 is mixed
    brk, cooling = lm.node_breaks(siglay, h, np.zeros(2), temps)
    one = lm.break_depth_m(lm.layer_depths_m(siglay[:, 0], 40.0), temps[:, 0])
    assert brk[0] == pytest.approx(one)
    assert cooling.tolist() == pytest.approx([11.0, 0.1])
    # Node 1 does cool, by a tenth of a degree: the app decides that is mixed. A column that never cools has no break.
    flat_brk, _ = lm.node_breaks(siglay[:, :1], h[:1], np.zeros(1), np.full((4, 1), 8.0))
    assert np.isnan(flat_brk[0])


def test_the_grid_carries_each_cells_break_and_cooling():
    lat = np.array([43.21, 43.24, 43.26])
    lon = np.array([-86.71, -86.74, -86.74])
    cells = lm.surface_grid(lat, lon, np.array([10.0, 12.0, 14.0]), cell_deg=0.05,
                            breaks_m=np.array([10.0, 14.0, np.nan]), cooling_c=np.array([6.0, 8.0, 0.5]))
    # [lat, lon, °C, break in metres (or None), cooling in °C]
    assert cells == [[43.225, -86.725, 11.0, 12.0, 7.0], [43.275, -86.725, 14.0, None, 0.5]]


def test_a_node_on_the_edge_of_lake_michigans_box_never_makes_a_cell_outside_it():
    # The 2026-12-01 12Z run had a node at exactly 84.75 W: its cell's centre fell east of the box and the app refused
    # the whole grid. Nodes on the eastern and northern edges are now left out, so every centre stays inside.
    lat = np.array([43.2, 46.2, 41.5, 44.0])
    lon = np.array([-84.75, -86.0, -86.0, -88.2])
    cells = lm.surface_grid(lat, lon, np.full(4, 10.0))
    assert all(41.5 <= c[0] <= 46.2 and -88.2 <= c[1] <= -84.75 for c in cells)
    assert len(cells) == 2


# ---------- more than one lake (docs/LAKES-WALLEYE-SPEC.md, sections 2 and 4) ----------

ERIE_SAMPLE = Path(__file__).resolve().parents[2] / "fixtures" / "leofs" / "monroe-3-nodes.20261205.t12z.f000.nc"
HURON = {"id": "huron", "model_source": "lmhofs", "lat": [43.0, 46.4], "lon": [-84.75, -79.6]}
ERIE = {"id": "erie", "model_source": "leofs", "lat": [41.3, 43.0], "lon": [-83.6, -78.8]}
LAKE_MICHIGAN = {"id": "michigan", "model_source": "lmhofs", "lat": [41.5, 46.2], "lon": [-88.2, -84.75]}


def test_the_erie_model_is_under_its_own_folder_with_the_same_names():
    run = utc(2026, 12, 5, 12)
    assert lm.file_url(run, "f", 0, "leofs") == "https://noaa-nos-ofs-pds.s3.amazonaws.com/leofs/netcdf/2026/12/05/leofs.t12z.20261205.fields.f000.nc"
    assert lm.file_url(run, "n", 5, "leofs").endswith("leofs.t12z.20261205.fields.n005.nc")
    # Lake Michigan's address is what it always was.
    assert lm.file_url(run, "f", 0) == lm.file_url(run, "f", 0, "lmhofs")


def test_lakes_are_grouped_by_the_model_that_covers_them():
    st_clair = {"id": "st_clair", "model_source": None, "lat": [42.25, 42.75], "lon": [-83.0, -82.35]}
    by = lm.lakes_by_source({"lakes": [LAKE_MICHIGAN, HURON, st_clair, ERIE]})
    assert {k: [lake["id"] for lake in v] for k, v in by.items()} == {"lmhofs": ["michigan", "huron"], "leofs": ["erie"]}
    # A model this job cannot read gets nothing, and neither does a lake with none.
    assert lm.lakes_by_source({"lakes": [{**ERIE, "model_source": "hecwfs"}, st_clair]}) == {}
    # An app that sends no lakes is asking for Lake Michigan, as before.
    old = lm.lakes_by_source({"ports": []})
    assert list(old) == ["lmhofs"] and [lake["id"] for lake in old["lmhofs"]] == ["michigan"]


def test_ports_go_with_their_lakes_model():
    setup = {"ports": [{"id": "a", "lake": "michigan"}, {"id": "b", "lake": "huron"}, {"id": "c", "lake": "erie"}, {"id": "d"}]}
    assert [p["id"] for p in lm.ports_on(setup, [LAKE_MICHIGAN, HURON])] == ["a", "b", "d"]   # no lake named: Lake Michigan
    assert [p["id"] for p in lm.ports_on(setup, [ERIE])] == ["c"]


def test_a_port_with_no_shore_gets_the_deepest_node_within_five_miles():
    port = {"id": "p", "lat": 41.9, "lon": -83.3, "shore": None}
    per_mile = 1 / (np.cos(np.radians(41.9)) * 69.17)
    out = np.array([0.2, 2.0, 4.9, 5.1, 12.0])                    # miles east of the port
    lat, lon = np.full(out.size, 41.9), -83.3 + out * per_mile
    h = np.array([1.0, 4.0, 6.0, 9.0, 18.0])                      # deeper nodes sit past five miles and are not used
    points = lm.sample_points(port, lat, lon, h)
    assert [(p["label"], p["node_index"], p["bottom_depth_m"]) for p in points] == [("near", 2, 6.0)]
    assert points[0]["port_id"] == "p" and points[0]["lon"] == round(float(lon[2]), 5)
    # The same with the shore left out altogether.
    assert lm.sample_points({"id": "p", "lat": 41.9, "lon": -83.3}, lat, lon, h) == points
    # No node within five miles: no point.
    assert lm.sample_points(port, lat[3:], lon[3:], h[3:]) == []
    # A port that names its shore is walked offshore as before, whatever is near it.
    assert lm.sample_points({**port, "shore": "west"}, lat, lon, h) == []


def test_a_port_by_the_ontario_line_takes_the_deepest_node_on_its_own_side():
    # Lake Erie Metropark, with the line running south down the Detroit River a mile and a half east of it.
    port = {"id": "p", "lat": 42.08, "lon": -83.19, "shore": None}
    per_mile = 1 / (np.cos(np.radians(42.08)) * 69.17)
    line = [[-83.19 + 1.5 * per_mile, 42.3], [-83.19 + 1.5 * per_mile, 41.8]]   # [lon, lat], north to south
    out = np.array([0.3, 1.0, 2.5, 4.0])                          # miles east of the port: the last two are across
    lat, lon = np.full(out.size, 42.08), -83.19 + out * per_mile
    h = np.array([2.0, 5.0, 9.0, 8.0])
    assert lm.sample_points(port, lat, lon, h)[0]["node_index"] == 2                       # no line: the deepest
    assert lm.sample_points(port, lat, lon, h, border=line)[0]["node_index"] == 1          # the deepest on its side
    assert list(lm.side_of(line, 42.08, -83.19, lat, lon)) == [-1, -1, 1, 1]               # walking south, east is left
    # Every node within reach is across the line: no point, never one from the other side.
    assert lm.sample_points(port, lat[2:], lon[2:], h[2:], border=line) == []
    # A line with nothing to it changes nothing, and neither does one far away.
    assert lm.sample_points(port, lat, lon, h, border=[])[0]["node_index"] == 2
    far = [[-80.0, 43.0], [-80.0, 42.0]]
    assert lm.sample_points(port, lat, lon, h, border=far)[0]["node_index"] == 2


def test_the_erie_sample_file_reads_like_lake_michigans():
    """Three real LEOFS nodes: the harbor mouth at Sterling State Park, the node the job picks for it, and the lake's deepest."""
    with netCDF4.Dataset(ERIE_SAMPLE) as d:
        lat, lon, h = d["lat"][:].data.astype(float), d["lon"][:].data.astype(float), d["h"][:].data.astype(float)
        siglay, temp, zeta = d["siglay"][:].data, d["temp"][0].data, d["zeta"][0].data
    lon = np.where(lon > 180, lon - 360, lon)
    port = {"id": "sterling", "lat": 41.91753, "lon": -83.33485, "shore": None}
    point = lm.sample_points(port, lat, lon, h)[0]
    assert (point["label"], point["node_index"]) == ("near", 1)
    assert round(point["bottom_depth_m"] * lm.FT_PER_M) == 22
    got = lm.summarize(siglay[:, 1], temp[:, 1], float(h[1]), band_top_c=(55 - 32) * 5 / 9, surface_m=float(zeta[1]))
    assert len(got["profile"]) == 20 and got["surface_temp_c"] == 5.87
    assert got["profile"][-1]["depth_m"] == pytest.approx((6.693 + 0.753) * 0.975, abs=0.01)
    # The grid over Lake Erie's box keeps all three; Lake Michigan's box keeps none.
    assert len(lm.surface_grid(lat, lon, temp[0], bounds=lm.lake_bounds({"lakes": [ERIE]}, "erie"))) == 3
    assert lm.surface_grid(lat, lon, temp[0]) == []


class Args:
    dry_run, hours = False, 0


def test_each_lake_gets_its_own_grid_and_a_model_that_fails_costs_only_its_own_lakes(monkeypatch):
    posted, read = [], []
    lat, lon = np.array([44.0, 44.0, 42.0]), np.array([-86.5, -83.0, -83.2])   # one node in each lake's box
    h, siglay = np.array([20.0, 10.0, 6.0]), np.tile(np.array([[-0.25], [-0.75]]), (1, 3))

    def grid(url):
        read.append(url)
        if "/leofs/" in url:
            raise RuntimeError("NetCDF: file not found")
        return lat, lon, h, siglay
    monkeypatch.setattr(lm, "read_grid", grid)
    monkeypatch.setattr(lm, "read_column", lambda url: (np.array([[10.0, 8.0, 6.0], [9.0, 7.0, 5.0]]), np.zeros(3)))
    monkeypatch.setattr(lm, "call", lambda site, method, body=None: posted.append(body) or {"profiles": 0})
    setup = {"lakes": [LAKE_MICHIGAN, HURON, ERIE], "ports": []}
    run = utc(2026, 12, 5, 12)
    assert lm.read_source("https://app.test", setup, "lmhofs", [LAKE_MICHIGAN, HURON], run, 12.8, Args) is True
    assert [(b["surface"]["lake"], len(b["surface"]["cells"])) for b in posted] == [("michigan", 1), ("huron", 1)]
    assert posted[0]["surface"]["cells"][0][:3] == [44.025, -86.475, 10.0] and posted[1]["surface"]["cells"][0][:3] == [44.025, -82.975, 8.0]
    assert all(b["points"] == [] and b["profiles"] == [] for b in posted)
    with pytest.raises(RuntimeError):
        lm.read_source("https://app.test", setup, "leofs", [ERIE], run, 12.8, Args)
    assert len(posted) == 2
