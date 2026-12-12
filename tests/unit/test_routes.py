import math

import pytest
from leocycle.models import NotFound
from leocycle.world.routes import HANDBUILT, REAL, Route, load_route, spec_for


@pytest.mark.parametrize("route_id", [s.id for s in HANDBUILT + REAL if not s.one_way] + ["gen-7-10-1", "gen-99-40-2"])
def test_route_is_a_closed_loop_of_the_stated_length_with_ridable_grades(route_id):
    route = load_route(route_id)
    points = list(zip(route.x, route.z, strict=True))
    length = sum(math.dist(a, b) for a, b in zip(points, points[1:] + points[:1], strict=True))
    assert length == pytest.approx(route.spec.length_m, rel=0.01)
    assert route.grade_at(0) == pytest.approx(route.grade_at(route.spec.length_m), abs=1e-9)
    assert max(abs(g) for g in route.grades) < 13.5


def test_grade_is_height_difference_over_distance():
    route = load_route("panoramapass")
    s = 6000.0
    expected = (route.elevation_at(s + 20) - route.elevation_at(s - 20)) / 40 * 100
    assert route.grade_at(s) == pytest.approx(expected, abs=0.3)


def test_procedural_routes_are_reproducible_from_their_id():
    first, again = Route(spec_for("gen-5-12-2")), Route(spec_for("gen-5-12-2"))
    assert first.x == again.x and first.y == again.y
    assert Route(spec_for("gen-6-12-2")).y != first.y


@pytest.mark.parametrize("route_id", ["nope", "gen-1-2-0", "gen-1-10-9", "gen-x"])
def test_unknown_routes_are_rejected(route_id):
    with pytest.raises(NotFound):
        load_route(route_id)


def test_sa_calobra_climbs_from_the_sea_to_the_pass_and_back():
    route = load_route("sa-calobra")
    top = route.spec.length_m / 2
    assert route.spec.length_m == pytest.approx(20_100, rel=0.05)
    assert route.elevation_at(0) < 40
    assert 650 < route.elevation_at(top) < 760
    assert route.elevation_at(top) == pytest.approx(max(route.y), abs=5)
    assert route.attribution[0].startswith("Map data © OpenStreetMap")


@pytest.mark.parametrize("route_id", [s.id for s in REAL])
def test_the_drawn_road_lies_under_the_ridden_line(route_id):
    route = load_route(route_id)
    road = route.scenery["road"]
    centre = [(road[i], road[i + 1], road[i + 2]) for i in range(0, len(road), 3)]
    for i in range(0, len(route.x), 200):
        x, z, y = min(centre, key=lambda p: math.dist(p[:2], (route.x[i], route.z[i])))
        assert math.dist((x, z), (route.x[i], route.z[i])) < 6
        assert y == pytest.approx(route.y[i], abs=3)


@pytest.mark.parametrize("route_id", [s.id for s in REAL if not s.out_and_back and not s.one_way])
def test_a_real_loop_has_no_short_dead_end(route_id):
    route = load_route(route_id)
    points = list(zip(route.x, route.z, strict=True))

    def apart(i, metres):
        steps = round(metres / route.spacing)
        return math.dist(points[i - steps], points[(i + steps) % len(points)])

    for i in range(len(points)):
        if apart(i, 30) < 6:
            assert apart(i, 80) < 15, f"stub at {i * route.spacing:.0f} m"


def test_the_esporles_loop_starts_with_flat_road():
    route = load_route("esporles")
    window = round(200 / route.spacing)
    last = round(3000 / route.spacing)
    assert abs(route.y[last] - route.y[0]) / 3000 < 0.015
    assert max(abs(route.y[i + window] - route.y[i]) for i in range(last - window)) / 200 < 0.035


@pytest.mark.parametrize("route_id", [s.id for s in REAL if s.one_way])
def test_a_one_way_route_runs_from_start_to_a_different_finish_without_wrapping(route_id):
    route = load_route(route_id)
    points = list(zip(route.x, route.z, strict=True))
    length = sum(math.dist(a, b) for a, b in zip(points, points[1:], strict=False))
    assert route.kind == "one_way"
    assert length == pytest.approx(route.spec.length_m, rel=0.002)
    assert route.spacing * (len(points) - 1) == pytest.approx(route.spec.length_m)
    assert math.dist(points[0], points[-1]) > 5000
    assert max(abs(g) for g in route.grades) < 13.5
    assert route.elevation_at(route.spec.length_m + 1000) == route.elevation_at(route.spec.length_m)
    assert route.elevation_at(-1000) == route.elevation_at(0)
    assert route.detail()["kind"] == "one_way"
    assert route.ascent_per_lap == pytest.approx(sum(max(b - a, 0) for a, b in zip(route.y, route.y[1:], strict=False)))


STAGES = {
    "transalp-1": {"km": (118, 126), "start": (560, 585), "end": (555, 575), "spot": (91745, (930, 960)), "peak": (940, 975)},
    "transalp-2": {"km": (90, 95), "start": (555, 575), "end": (940, 960), "spot": (76610, (1360, 1380)), "peak": (1365, 1390)},
    "transalp-3": {"km": (74, 77), "start": (940, 955), "end": (265, 280), "spot": (46116, (545, 565)), "peak": (970, 990)},
    "transalp-4": {"km": (114, 118), "start": (268, 278), "end": (75, 90), "spot": (18385, (230, 250)), "peak": (780, 830)},
}


@pytest.mark.parametrize("route_id", STAGES)
def test_the_transalp_stages_have_the_stated_length_and_heights(route_id):
    stage = STAGES[route_id]
    route = load_route(route_id)
    assert stage["km"][0] < route.spec.length_m / 1000 < stage["km"][1]
    assert stage["start"][0] < route.elevation_at(0) < stage["start"][1]
    assert stage["end"][0] < route.elevation_at(route.spec.length_m) < stage["end"][1]
    at, (low, high) = stage["spot"]
    assert low < route.elevation_at(at) < high
    assert stage["peak"][0] < max(route.y) < stage["peak"][1]
    assert max(abs(g) for g in route.grades) < 12.1
    credits = " ".join(route.attribution)
    assert "OpenStreetMap" in credits
    assert ("Austria terrain data" in credits) == (route_id in ("transalp-1", "transalp-2"))


def test_each_transalp_stage_starts_where_the_last_one_ends():
    stages = [load_route(f"transalp-{n}") for n in (1, 2, 3, 4)]
    for before, after in zip(stages, stages[1:], strict=False):
        assert before.elevation_at(before.spec.length_m) == pytest.approx(after.elevation_at(0), abs=12)
