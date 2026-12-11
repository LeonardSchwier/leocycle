import math

import pytest
from leocycle.models import NotFound
from leocycle.world.routes import HANDBUILT, Route, load_route, spec_for


@pytest.mark.parametrize("route_id", [s.id for s in HANDBUILT] + ["gen-7-10-1", "gen-99-40-2"])
def test_route_is_a_closed_loop_of_the_stated_length_with_ridable_grades(route_id):
    route = load_route(route_id)
    points = list(zip(route.x, route.z, strict=True))
    length = sum(math.dist(a, b) for a, b in zip(points, points[1:] + points[:1], strict=True))
    assert length == pytest.approx(route.spec.length_m, rel=0.01)
    assert route.grade_at(0) == pytest.approx(route.grade_at(route.spec.length_m), abs=1e-9)
    assert max(abs(g) for g in route.grades) < 13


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
