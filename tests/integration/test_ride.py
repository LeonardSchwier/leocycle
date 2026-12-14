import asyncio
from pathlib import Path

import pytest
from conftest import PROFILE, Harness
from leocycle.fit.export import validate_activity
from leocycle.models import RideError
from leocycle.workouts.library import builtin_workouts


def records(harness, activity):
    return harness.database.records(activity["id"])


def test_free_ride_is_recorded_once_per_second_and_exported_as_fit(harness):
    harness.service.start("talrunde")
    harness.advance(120)
    activity = harness.service.finish()
    assert activity["status"] == "completed"
    assert activity["distance_meters"] > 700
    assert activity["duration_seconds"] == pytest.approx(120, abs=0.2)
    assert len(records(harness, activity)) == 120
    assert 150 < activity["average_power"] < 220
    messages = validate_activity(Path(activity["fit_file_path"]).read_bytes())
    assert len(messages["record_mesgs"]) == 120
    sample = messages["record_mesgs"][60]
    assert {"power", "heart_rate", "cadence", "distance", "enhanced_speed", "enhanced_altitude"} <= set(sample)
    assert not any("position" in key for key in sample)
    session = messages["session_mesgs"][0]
    assert session["sub_sport"] == "virtual_activity"
    assert session["total_distance"] == pytest.approx(activity["distance_meters"], abs=1)


def test_recorded_values_from_simulated_sensors_are_marked_estimated(harness):
    harness.service.start("talrunde")
    harness.advance(3)
    activity = harness.service.finish()
    assert activity["simulated"] and "Simulation" in activity["name"]
    assert records(harness, activity)[0]["data_quality"]["power"] == "estimated"


def test_pause_stops_time_distance_and_unloads_the_trainer(harness):
    harness.service.start("waldhuegel")
    harness.advance(60)
    harness.service.pause()
    before = harness.service.telemetry()
    asyncio.run(harness.service.make_trainer_safe())
    harness.advance(60)
    after = harness.service.telemetry()
    assert (after["distance"], after["elapsed_time"], after["speed"]) == (before["distance"], before["elapsed_time"], 0)
    assert harness.trainer.commands[-1] == ("grade", 0.0)
    harness.service.resume()
    harness.advance(5)
    activity = harness.service.finish()
    assert [e["kind"] for e in harness.database.events(activity["id"])] == ["pause", "resume"]


def test_trainer_gets_the_route_grade_in_free_ride_and_watts_in_erg(harness):
    harness.service.start("panoramapass", start_m=4000)
    harness.advance(2)
    asyncio.run(harness.service.control_trainer())
    name, grade = harness.trainer.commands[-1]
    assert name == "grade" and grade > 2
    harness.service.finish()
    workout = next(w for w in builtin_workouts() if w["id"] == "builtin-test-short")
    harness.service.start("talrunde", workout=workout, erg=True)
    harness.advance(5)
    asyncio.run(harness.service.control_trainer())
    name, watts = harness.trainer.commands[-1]
    assert name == "power" and 75 < watts < 150


def test_workout_advances_and_creates_one_lap_per_step(harness):
    workout = next(w for w in builtin_workouts() if w["id"] == "builtin-test-short")
    harness.service.start("talrunde", workout=workout, erg=True)
    harness.advance(310, step=0.25)
    snapshot = harness.service.telemetry()["workout"]
    assert snapshot["finished"] and harness.service.state == "running"
    activity = harness.service.finish()
    messages = validate_activity(Path(activity["fit_file_path"]).read_bytes())
    assert len(messages["lap_mesgs"]) == 5


def test_losing_the_heart_rate_sensor_keeps_the_ride_going(harness):
    harness.service.start("talrunde")
    harness.advance(5)
    harness.heart.drop()
    harness.advance(5)
    live = harness.service.telemetry()
    assert harness.service.state == "running"
    assert live["heart_rate"] is None and live["quality"]["heart_rate"] == "lost"


def test_losing_the_power_meter_warns_and_never_uses_trainer_power(harness):
    harness.service.start("talrunde")
    harness.advance(20)
    harness.trainer.status.reported_power = 400
    harness.meter.drop()
    harness.advance(3)
    live = harness.service.telemetry()
    assert live["power"] is None and live["quality"]["power"] == "lost"
    assert any("Power meter" in m["message"] for m in harness.of_type("warning"))
    activity = harness.service.finish()
    last = records(harness, activity)[-1]
    assert (last["power"], last["trainer_power"]) == (None, 400)


def test_losing_the_trainer_pauses_until_it_is_back(harness):
    harness.service.start("talrunde")
    harness.advance(5)
    harness.trainer.drop()
    assert harness.service.state == "paused" and harness.service.pause_reason == "trainer_lost"
    with pytest.raises(RideError):
        harness.service.resume()
    from leocycle.models import ConnectionState

    harness.trainer._set_state(ConnectionState.CONNECTED)
    assert harness.of_type("connection_restored")
    harness.service.resume()
    assert harness.service.state == "running"


def test_closing_every_browser_pauses_the_ride_after_a_grace_period(harness):
    harness.service.start("talrunde")
    harness.advance(10, clients=0)
    assert harness.service.state == "running"
    harness.advance(25, clients=0)
    assert harness.service.state == "paused"


@pytest.mark.parametrize("action", ["resume", "save", "discard"])
def test_recovery_after_a_crash(harness, tmp_path, action):
    harness.service.start("talrunde")
    harness.advance(90)
    before = harness.service.telemetry()
    restarted = Harness(tmp_path, harness.database)
    pending = restarted.service.interrupted()
    assert len(pending) == 1
    activity_id = pending[0]["id"]
    result = restarted.service.recover(activity_id, action)
    if action == "resume":
        assert restarted.service.state == "paused"
        live = restarted.service.telemetry()
        assert live["distance"] == pytest.approx(before["distance"], abs=10)
        assert live["elapsed_time"] == pytest.approx(90, abs=1)
        restarted.service.resume()
        restarted.advance(10)
        assert restarted.service.finish()["duration_seconds"] == pytest.approx(100, abs=1)
    elif action == "save":
        assert result["status"] == "incomplete" and "unvollstaendig" in result["fit_file_path"]
    else:
        assert restarted.database.activity(activity_id) is None


def test_an_unfinished_activity_cannot_be_exported(harness):
    activity = harness.service.start("talrunde")
    with pytest.raises(RideError):
        harness.service.export_fit(activity["id"])


def test_ride_needs_a_profile_and_a_power_meter(tmp_path):
    bare = Harness(tmp_path)
    with pytest.raises(RideError, match="body weight"):
        bare.service.start("talrunde")
    bare.database.save_profile(PROFILE)
    bare.meter.drop()
    with pytest.raises(RideError, match="power meter"):
        bare.service.start("talrunde")


def test_changing_ftp_leaves_past_activities_alone(harness):
    harness.service.start("talrunde")
    harness.advance(3)
    activity = harness.service.finish()
    harness.database.save_profile({**PROFILE, "ftp_watts": 300})
    assert harness.database.activity(activity["id"])["ftp_at_activity"] == 250


def test_lost_connection_warning_follows_the_language(harness):
    harness.service.start("waldhuegel")
    harness.heart.drop()
    assert "Heart rate sensor lost the connection." in [m["message"] for m in harness.of_type("warning")]


def test_lost_connection_warning_is_german_when_german_is_chosen(harness):
    from leocycle.i18n import set_language

    set_language("de")
    harness.service.start("waldhuegel")
    harness.meter.drop()
    assert "Powermeter hat die Verbindung verloren." in [m["message"] for m in harness.of_type("warning")]


def test_telemetry_energy_is_kilocalories_converted_from_work(harness):
    harness.service.start("talrunde")
    harness.advance(600)
    live = harness.service.telemetry()
    work_kj = harness.service.ride.power.total / 1000
    assert work_kj > 80
    assert live["kcal"] == pytest.approx(work_kj / 4.184 / 0.24, abs=0.05)
    assert live["kcal"] != pytest.approx(work_kj, abs=0.1)
    finished = harness.service.finish()
    assert finished["work_kj"] == pytest.approx(work_kj, abs=0.05)


def test_unattended_pause_unloads_the_trainer(harness):
    harness.service.start("waldhuegel")
    harness.advance(5)
    asyncio.run(harness.service.control_trainer())
    harness.trainer.rider.grade = 5.0
    harness.advance(31, clients=0)
    assert harness.service.state == "paused" and harness.service.pause_reason == "unattended"
    asyncio.run(harness.service.control_trainer())
    assert harness.trainer.commands[-1] == ("grade", 0.0)
    assert harness.trainer.rider.grade == 0.0
    count = len(harness.trainer.commands)
    asyncio.run(harness.service.control_trainer())
    assert len(harness.trainer.commands) == count
