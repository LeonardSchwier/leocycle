import pytest
from conftest import PROFILE
from leocycle.database.db import Database
from leocycle.gamification.progress import Progress, format_time
from leocycle.gamification.rules import (
    CLIMBS,
    RideFacts,
    climb_times,
    evaluate,
    level_for,
    level_start,
    resolve,
)
from leocycle.i18n import set_language
from leocycle.world.routes import REAL, load_route


def facts(activity_id="a", ended_at=1.0, distance_m=5000.0, ascent_m=0.0, seconds=600.0, route_id="talrunde", **extra):
    return RideFacts(activity_id, ended_at, distance_m, ascent_m, seconds, route_id, extra.pop("route_completed", False), extra.pop("workout_completed", False), extra.pop("climbs", {}))


def trace(speed, seconds, power_ok=True):
    return [(float(t), speed * t, power_ok) for t in range(1, seconds + 1)]


def activity(identifier, started_at, route_id="talrunde", distance=5000.0, ascent=0.0, seconds=600.0, **extra):
    return {
        "id": identifier,
        "status": extra.pop("status", "completed"),
        "started_at": started_at,
        "ended_at": started_at + seconds,
        "duration_seconds": seconds,
        "distance_meters": distance,
        "elevation_gain_meters": ascent,
        "route_id": route_id,
        "route_start_m": extra.pop("route_start_m", 0.0),
        "simulated": extra.pop("simulated", False),
        **extra,
    }


def store(database, **kwargs):
    stored = activity(**kwargs)
    database.create_activity(stored)
    return stored


def add_records(database, identifier, points):
    for elapsed, distance, ok in points:
        database.add_record(
            identifier,
            {"timestamp": 1.0 + elapsed, "elapsed": elapsed, "virtual_distance": distance, "data_quality": {"power": "ok" if ok else "lost"}},
        )


@pytest.fixture
def database(tmp_path):
    return Database(tmp_path / "leocycle.db")


def test_points_come_from_distance_climb_and_finished_workouts():
    assert facts(distance_m=10_000, ascent_m=200).xp == 200
    assert facts(distance_m=10_000, ascent_m=200, workout_completed=True).xp == 250
    assert facts(distance_m=0).xp == 0


def test_levels_need_more_points_each_time():
    assert [level_start(n) for n in (1, 2, 3, 4)] == [0, 100, 250, 450]
    assert (level_for(0).level, level_for(99).level, level_for(100).level, level_for(449).level, level_for(450).level) == (1, 1, 2, 3, 4)
    inside = level_for(180)
    assert (inside.into_xp, inside.span_xp) == (80, 150)


def test_achievements_are_earned_by_the_ride_that_reaches_them():
    rides = [
        facts("a", 10, distance_m=60_000),
        facts("b", 20, distance_m=60_000, ascent_m=1100, seconds=3700),
        facts("c", 5, distance_m=1000),
    ]
    earned = evaluate(rides)
    assert earned["first_ride"].activity_id == "c"
    assert earned["distance_100"].activity_id == "b"
    assert earned["climb_1000"].activity_id == "b"
    assert earned["hour_ride"].activity_id == "b"
    assert "distance_500" not in earned
    assert "workout_done" not in earned


def test_a_workout_and_every_real_route_are_achievements():
    rides = [facts(spec.id, i, route_id=spec.id, route_completed=True) for i, spec in enumerate(REAL)]
    assert "all_routes" not in evaluate(rides[:-1])
    assert evaluate(rides)["all_routes"].activity_id == REAL[-1].id
    assert evaluate([facts(workout_completed=True)])["workout_done"].activity_id == "a"
    assert "level_5" in evaluate([facts(distance_m=100_000, ascent_m=2000)])


def test_the_main_climb_time_is_taken_from_the_recorded_samples():
    length = load_route("sa-calobra").spec.length_m
    found = climb_times(trace(3.0, 3400), 0.0, "sa-calobra", length)
    assert found == {"sa-calobra-main": pytest.approx(resolve(CLIMBS[0])[1] / 3.0, abs=0.1)}


def test_a_climb_counts_only_when_ridden_from_its_start_to_its_end_with_a_power_reading():
    length = load_route("sa-calobra").spec.length_m
    assert climb_times(trace(3.0, 3400), 100.0, "sa-calobra", length) == {}
    assert climb_times(trace(3.0, 3000), 0.0, "sa-calobra", length) == {}
    assert climb_times([*trace(3.0, 1000), (1001.0, 3003.0, False), *trace(3.0, 3400)[1001:]], 0.0, "sa-calobra", length) == {}
    assert climb_times(trace(3.0, 3400), 0.0, "talrunde", 8000.0) == {}


def test_the_faster_lap_counts_when_a_segment_is_ridden_twice():
    length = load_route("genova").spec.length_m
    begin, end = resolve(CLIMBS[2])
    lap = round(length / 3.0)
    slow = trace(length / lap, lap)
    fast = [(lap + float(i), length + 6.0 * i, True) for i in range(1, 300)]
    found = climb_times([*slow, *fast], begin, "genova", length)
    assert found == {"genova-ramp": pytest.approx((end - begin) / 6.0, abs=0.3)}


def test_times_are_formatted_for_notices():
    assert (format_time(65.4), format_time(3725)) == ("1:05", "1:02:05")


def test_gamification_is_off_by_default(database):
    assert database.profile() is None
    database.save_profile(PROFILE)
    stored = database.profile()
    assert stored is not None and stored["gamification"] is False
    assert Progress(database).enabled() is False
    database.save_profile({**PROFILE, "gamification": True})
    assert Progress(database).enabled() is True


def test_past_activities_are_counted_when_progress_is_switched_on(database):
    store(database, identifier="old", started_at=100.0, distance=30_000.0, ascent=400.0)
    store(database, identifier="new", started_at=5000.0, distance=80_000.0, ascent=100.0, seconds=4000.0)
    progress = Progress(database)
    progress.sync()
    summary = progress.summary()
    assert summary["xp"] == 300 + 200 + 800 + 50
    assert summary["level"] == level_for(1350).level
    assert summary["rides"] == 2
    earned = {a["id"]: a["earned_at"] for a in summary["achievements"]}
    assert earned["first_ride"] == 700.0
    assert earned["distance_100"] == 9000.0
    assert earned["hour_ride"] == 9000.0
    assert earned["climb_1000"] is None


def test_rides_with_simulated_sensors_short_rides_and_open_recordings_earn_nothing(database):
    store(database, identifier="sim", started_at=1.0, distance=50_000.0, simulated=True)
    store(database, identifier="tiny", started_at=2.0, distance=400.0)
    store(database, identifier="open", started_at=3.0, distance=9000.0, status="recording")
    progress = Progress(database)
    progress.sync()
    summary = progress.summary()
    assert (summary["xp"], summary["rides"]) == (0, 0)
    assert all(a["earned_at"] is None for a in summary["achievements"])


def test_the_best_climb_time_is_kept_and_only_beaten_by_a_faster_ride(database):
    store(database, identifier="first", started_at=10.0, route_id="genova", distance=1000.0, seconds=300.0, route_start_m=resolve(CLIMBS[2])[0])
    add_records(database, "first", trace(3.6, 300))
    store(database, identifier="slower", started_at=1000.0, route_id="genova", distance=1000.0, seconds=400.0, route_start_m=resolve(CLIMBS[2])[0])
    add_records(database, "slower", trace(2.7, 400))
    progress = Progress(database)
    progress.sync()
    (ramp,) = [c for c in progress.summary()["climbs"] if c["id"] == "genova-ramp"]
    length = resolve(CLIMBS[2])[1] - resolve(CLIMBS[2])[0]
    assert ramp["best_seconds"] == pytest.approx(length / 3.6, abs=0.1)
    assert ramp["achieved_at"] == 310.0
    assert progress.climbs("sa-calobra")[0]["best_seconds"] is None
    store(database, identifier="faster", started_at=2000.0, route_id="genova", distance=1000.0, seconds=200.0, route_start_m=resolve(CLIMBS[2])[0])
    add_records(database, "faster", trace(4.5, 200))
    progress.sync()
    assert progress.climbs("genova")[0]["best_seconds"] == pytest.approx(length / 4.5, abs=0.1)


def test_deleting_an_activity_takes_its_points_and_achievements_with_it(database):
    store(database, identifier="gone", started_at=10.0, distance=20_000.0)
    progress = Progress(database)
    progress.sync()
    summary = progress.summary()
    assert summary["xp"] == 200
    assert {a["id"]: a["earned_at"] is not None for a in summary["achievements"]}["first_ride"]
    database.delete_activity("gone")
    summary = progress.summary()
    assert (summary["xp"], summary["level"], summary["rides"]) == (0, 1, 0)
    assert all(a["earned_at"] is None for a in summary["achievements"])
    assert database.progress_rides() == []


def test_every_climb_is_resolved_from_the_elevation_profile_to_a_sustained_climb():
    for climb in CLIMBS:
        route = load_route(climb.route_id)
        start, end = resolve(climb)
        rise = route.elevation_at(end) - route.elevation_at(start)
        assert 0 <= start < end <= route.spec.length_m
        assert end - start >= 500
        assert rise > 0
        assert rise / (end - start) >= 0.03
    summit = load_route("sa-calobra")
    start, end = resolve(CLIMBS[0])
    assert summit.elevation_at(start) < 30
    assert summit.elevation_at(end) > 700


def test_notices_are_translated_and_announced_once(database):
    store(database, identifier="a", started_at=10.0, distance=20_000.0)
    progress = Progress(database)
    set_language("de")
    announced = set()
    before = progress.state()
    progress.sync()
    messages = progress._unannounced(progress._changes(before, progress.state()), announced)
    assert "Level 2 erreicht." in messages
    assert "Erfolg erreicht: Erste Fahrt" in messages
    assert progress._unannounced(progress._changes(before, progress.state()), announced) == []


def one_way_completion(start_m, distance):
    from leocycle.gamification.progress import facts_for

    route = load_route("transalp-1")
    ride = activity("t", 1000.0, route_id="transalp-1", distance=distance, route_start_m=start_m)
    return facts_for(ride, []).route_completed, route.spec.length_m


def test_a_one_way_ride_from_the_start_to_the_finish_completes_the_route():
    _, length = one_way_completion(0.0, 0.0)
    assert one_way_completion(0.0, length)[0] is True


def test_a_one_way_ride_that_starts_mid_route_does_not_complete_it():
    _, length = one_way_completion(0.0, 0.0)
    assert one_way_completion(length * 0.5, length * 0.5)[0] is False


def test_a_loop_ride_still_completes_after_one_lap():
    from leocycle.gamification.progress import facts_for

    length = load_route("talrunde").spec.length_m
    assert facts_for(activity("l", 1000.0, distance=length, route_start_m=length * 0.62), []).route_completed is True
