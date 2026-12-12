import importlib.util
import math
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "build_route.py"
spec = importlib.util.spec_from_file_location("build_route", SCRIPT)
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def straight(count, step=5.0):
    return [(i * step, 0.0, 100.0 + i * 0.1) for i in range(count)]


def test_uniform_keeps_both_ends_of_an_open_line():
    xs, ys, zs, length = build.uniform(straight(41), closed=False)
    assert length == pytest.approx(200)
    assert len(xs) == 41
    assert (xs[0], xs[-1]) == (0.0, pytest.approx(200))
    assert ys[-1] == pytest.approx(104)


def test_uniform_closes_a_loop_without_repeating_the_start():
    ring = [(100 * math.cos(a / 40 * math.tau), 100 * math.sin(a / 40 * math.tau), 0.0) for a in range(40)]
    xs, _, _, length = build.uniform(ring)
    assert len(xs) == round(length / build.SPACING)


def test_gentle_does_not_blend_the_two_ends_of_an_open_line():
    rough = [100.0] * 50 + [110.0] * 50
    open_line = build.gentle(rough, 5.0, 0.12, closed=False)
    assert open_line[-1] - open_line[0] > 9
    loop = build.gentle(rough, 5.0, 0.12, closed=True)
    assert abs(loop[-1] - loop[0]) <= 0.12 * 5.0 + 0.01


def test_every_step_of_an_open_line_stays_under_the_steepest_grade():
    rough = [0.0] * 30 + [80.0] * 30
    smooth = build.gentle(rough, 5.0, 0.12, closed=False)
    assert max(abs(b - a) for a, b in zip(smooth, smooth[1:], strict=False)) <= 0.12 * 5.0 + 1e-9


def test_a_long_steep_open_line_is_brought_under_the_limit_without_drifting_away():
    ramp = [i * 0.9 for i in range(100)] + [89.1] * 400
    smooth = build.gentle(ramp, 5.0, 0.12, closed=False)
    assert max(abs(b - a) for a, b in zip(smooth, smooth[1:], strict=False)) <= 0.12 * 5.0 + 1e-9
    assert smooth[0] == pytest.approx(0.0, abs=16)
    assert smooth[-1] == pytest.approx(89.1, abs=16)


def test_a_line_that_is_gentle_already_is_kept():
    flat = [100.0 + 0.3 * i for i in range(50)]
    assert build.within_slope(flat, 0.6) == pytest.approx(flat)


def test_a_one_way_line_is_ridden_once_from_start_to_finish():
    line = [(x, z, False) for x, z, _ in straight(20)]
    heights = [float(i) for i in range(20)]
    ridden = build.ridden_line(line, heights, False, True)
    assert len(ridden) == 20
    assert ridden[0][0] == 0 and ridden[-1][0] == 95
    assert len(build.ridden_line(line, heights, False)) == 19


def test_a_one_way_line_keeps_its_ends_when_they_are_close_together():
    line = [(i * 5.0, 0.0, False) for i in range(60)]
    line += [(295.0 - i * 5.0, 1.0, False) for i in range(1, 60)]
    kept = build.without_dead_ends(line, closed=False)
    assert kept[0] == line[0]
    assert kept[-1] == line[-1]


def test_a_short_route_is_fetched_with_one_box_as_before():
    waypoints = [(52.0, 13.0), (52.1, 13.2)]
    assert build.street_boxes(waypoints) == ["51.988,12.982,52.112,13.218"]


def test_a_long_route_is_fetched_in_boxes_along_the_route():
    waypoints = [(48.1, 11.5), (47.4, 11.8)]
    boxes = [tuple(float(v) for v in box.split(",")) for box in build.street_boxes(waypoints)]
    assert len(boxes) >= 8
    for south, west, north, east in boxes:
        assert north - south < 0.4 and east - west < 0.5
    for lat, lon in waypoints:
        assert any(s <= lat <= n and w <= lon <= e for s, w, n, e in boxes)
    for (_, _, north, _), (south, _, _, _) in zip(boxes, boxes[1:], strict=False):
        assert south < north


def test_street_query_filters_classes_only_for_split_requests():
    assert build.street_query("1,2,3,4", {"primary", "tertiary"}, True) == 'way["highway"~"^(primary|tertiary)$"](1,2,3,4);out body geom;'
    assert build.street_query("1,2,3,4", {"primary"}, False) == 'way["highway"](1,2,3,4);out body geom;'


def test_a_short_corridor_is_one_query_and_a_long_one_overlaps_in_pieces():
    assert build.corridor_pieces([str(i) for i in range(100)]) == [[str(i) for i in range(100)]]
    points = [str(i) for i in range(400)]
    pieces = build.corridor_pieces(points)
    assert len(pieces) > 1
    assert all(len(piece) <= build.CORRIDOR_PIECE + 1 for piece in pieces)
    assert pieces[0][-1] == pieces[1][0]
    assert {p for piece in pieces for p in piece} == set(points)


def test_merged_results_keep_each_element_once():
    first = [{"type": "way", "id": 1}, {"type": "node", "id": 1}]
    second = [{"type": "way", "id": 1}, {"type": "way", "id": 2}]
    assert build.merged([first, second]) == [{"type": "way", "id": 1}, {"type": "node", "id": 1}, {"type": "way", "id": 2}]


def test_only_paved_cycle_ways_and_signed_tracks_are_ridden_when_tracks_are_allowed():
    assert build.cycle_track({"highway": "primary"})
    assert build.cycle_track({"highway": "cycleway", "surface": "asphalt"})
    assert build.cycle_track({"highway": "cycleway"})
    assert not build.cycle_track({"highway": "cycleway", "surface": "gravel"})
    assert build.cycle_track({"highway": "track", "surface": "asphalt", "bicycle": "designated"})
    assert not build.cycle_track({"highway": "track", "surface": "asphalt"})
    assert not build.cycle_track({"highway": "track", "surface": "ground", "bicycle": "yes"})
    assert not build.cycle_track({"highway": "path", "bicycle": "yes"})


def test_the_stages_are_one_way_routes_from_munich_to_riva():
    stages = {k: v for k, v in build.ROUTES.items() if k.startswith("transalp-")}
    assert sorted(stages) == ["transalp-1", "transalp-2", "transalp-3", "transalp-4"]
    assert all(s["one_way"] and not s["out_and_back"] for s in stages.values())
    for a, b in zip(sorted(stages), sorted(stages)[1:], strict=False):
        assert math.dist(stages[a]["waypoints"][-1], stages[b]["waypoints"][0]) < 0.02
