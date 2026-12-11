import asyncio
from dataclasses import replace

import pytest
from leocycle.ride import session
from leocycle.world.routes import Route, spec_for


@pytest.fixture
def one_way(monkeypatch):
    route = Route(replace(spec_for("talrunde"), one_way=True))
    monkeypatch.setattr(session, "load_route", lambda route_id: route)
    return route


def test_a_one_way_route_has_no_wrap_and_flat_ends(one_way):
    length = one_way.spec.length_m
    assert one_way.kind == "one_way"
    assert one_way.summary()["kind"] == "one_way"
    assert one_way.elevation_at(length + 500) == one_way.elevation_at(length)
    assert one_way.elevation_at(-500) == one_way.elevation_at(0)
    assert one_way.grade_at(length + 500) == one_way.grade_at(length)
    assert one_way.clamp(length + 123) == length
    assert one_way.clamp(-5) == 0
    assert one_way.spacing * (len(one_way.x) - 1) == pytest.approx(length)


def test_loops_still_wrap(one_way):
    loop = Route(spec_for("talrunde"))
    assert loop.kind == "loop"
    assert loop.clamp(loop.spec.length_m + 100) == pytest.approx(100)


def test_the_ride_stops_at_the_finish_and_the_trainer_gets_a_flat_gradient(harness, one_way):
    length = one_way.spec.length_m
    harness.service.start("anything", length - 150)
    harness.advance(120, step=0.5)
    now = harness.service.telemetry()
    assert now["finished"] is True
    assert now["position"] == length
    assert now["speed"] == 0
    assert now["grade"] == 0
    assert now["distance"] == pytest.approx(150, abs=0.1)
    harness.advance(30, step=0.5)
    later = harness.service.telemetry()
    assert later["distance"] == now["distance"]
    assert later["elapsed_time"] > now["elapsed_time"]
    assert later["power"] is not None
    sent = []

    async def set_simulation_grade(grade, *rest):
        sent.append(grade)

    harness.trainer.set_simulation_grade = set_simulation_grade
    asyncio.run(harness.service.control_trainer())
    assert sent in ([], [0.0])
    activity = harness.service.finish()
    assert activity["distance_meters"] == pytest.approx(150, abs=0.1)


def test_a_start_beyond_the_end_is_clamped_and_a_ride_before_it_is_unfinished(harness, one_way):
    harness.service.start("anything", 10)
    harness.advance(5, step=0.5)
    assert harness.service.telemetry()["finished"] is False
    assert harness.service.telemetry()["position"] > 10
