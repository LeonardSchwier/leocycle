from datetime import UTC, datetime

import pytest
from garmin_fit_sdk import Encoder, Profile
from leocycle.models import InvalidWorkout
from leocycle.workouts.executor import WorkoutExecutor
from leocycle.workouts.importers import import_workout
from leocycle.workouts.library import builtin_workouts
from leocycle.workouts.model import flatten, present, repeat, step

ZWO = b"""<workout_file><name>Test ZWO</name><description>d</description><sportType>bike</sportType><workout>
<Warmup Duration="300" PowerLow="0.40" PowerHigh="0.70"/>
<IntervalsT Repeat="3" OnDuration="60" OffDuration="30" OnPower="1.2" OffPower="0.5"><textevent timeoffset="1" message="go"/></IntervalsT>
<SteadyState Duration="120" Power="0.9"/><FreeRide Duration="60"/><Cooldown Duration="120" PowerLow="0.6" PowerHigh="0.4"/>
</workout></workout_file>"""

ERG = b"""[COURSE HEADER]
VERSION = 2
DESCRIPTION = two steps
FILE NAME = steps.erg
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0\t100
5\t100
5\t200
10\t250
[END COURSE DATA]
"""


def fit_file(file_type: str, steps: list[dict]) -> bytes:
    encoder = Encoder()
    encoder.write_mesg({"mesg_num": Profile["mesg_num"]["FILE_ID"], "type": file_type, "manufacturer": "development", "time_created": datetime.now(UTC)})
    encoder.write_mesg({"mesg_num": Profile["mesg_num"]["WORKOUT"], "sport": "cycling", "wkt_name": "Garmin", "num_valid_steps": len(steps)})
    for index, fields in enumerate(steps):
        encoder.write_mesg({"mesg_num": Profile["mesg_num"]["WORKOUT_STEP"], "message_index": index, **fields})
    return bytes(encoder.close())


def timed(seconds: int, low: int, high: int, intensity: str = "active") -> dict:
    return {"duration_type": "time", "duration_value": seconds * 1000, "target_type": "power", "target_value": 0,
            "custom_target_value_low": low, "custom_target_value_high": high, "intensity": intensity}


def test_zwo_import():
    workout = import_workout(ZWO, "x.zwo")
    segments = flatten(workout.steps)
    assert workout.name == "Test ZWO"
    assert len(segments) == 10
    assert [s.step_type for s in segments[:3]] == ["warmup", "interval", "recovery"]
    assert (segments[0].target_value, segments[0].target_value_end) == (40, 70)
    assert segments[8].target_type == "none"
    assert present({"steps": workout.steps})["total_duration"] == 300 + 270 + 120 + 60 + 120


def test_erg_import_keeps_steps_and_ramps_in_watts():
    workout = import_workout(ERG, "x.erg")
    first, second = flatten(workout.steps)
    assert (workout.name, first.duration_seconds, first.target_value, first.target_value_end) == ("steps", 300, 100, None)
    assert (second.target_type, second.target_value, second.target_value_end) == ("watts", 200, 250)


def test_mrc_percent_columns_become_ftp_targets():
    workout = import_workout(ERG.replace(b"WATTS", b"PERCENT"), "x.mrc")
    assert flatten(workout.steps)[0].target_type == "ftp_percent"


def test_fit_workout_import_with_watts_percent_zone_and_repeat():
    data = fit_file(
        "workout",
        [
            timed(600, 1150, 1170, "warmup"),
            timed(120, 105, 115, "interval"),
            timed(60, 50, 60, "rest"),
            {"duration_type": "repeat_until_steps_cmplt", "duration_value": 1, "target_type": "open", "target_value": 4},
            {"duration_type": "distance", "duration_value": 200000, "target_type": "power", "target_value": 2, "intensity": "cooldown"},
        ],
    )
    workout = import_workout(data, "w.fit")
    segments = flatten(workout.steps)
    assert workout.name == "Garmin"
    assert len(segments) == 10
    assert (segments[0].target_type, segments[0].target_value) == ("watts", 160)
    assert (segments[1].target_type, segments[1].target_value) == ("ftp_percent", 110)
    assert segments[2].step_type == "recovery"
    assert (segments[-1].distance_meters, segments[-1].target_value) == (2000, 65)


@pytest.mark.parametrize(
    "data,name,message",
    [
        (fit_file("activity", [timed(60, 100, 100)]), "a.fit", "workout"),
        (b"not a fit file at all", "a.fit", "FIT header"),
        (fit_file("workout", [timed(60, 100, 100)])[:-3], "a.fit", "damaged"),
        (fit_file("workout", [{"duration_type": "open", "target_type": "open", "target_value": 0}]), "a.fit", "duration type"),
        (fit_file("workout", [{"duration_type": "time", "duration_value": 1000, "target_type": "heart_rate", "target_value": 2}]), "a.fit", "target type"),
        (b"<workout_file>", "a.zwo", "XML"),
        (b'<!DOCTYPE x [<!ENTITY a "b">]><workout_file/>', "a.zwo", "DOCTYPE"),
        (b"<workout_file><workout><Jump/></workout></workout_file>", "a.zwo", "Jump"),
        (b"<workout_file><workout/></workout_file>", "a.zwo", "no steps"),
        (b"[COURSE HEADER]\nMINUTES HEARTRATE\n[END COURSE HEADER]\n", "a.erg", "MINUTES"),
        (ERG.replace(b"5\t200", b"1\t200"), "a.erg", "backwards"),
        (b"x", "a.txt", "Supported formats"),
        (b'<workout_file><workout><IntervalsT Repeat="inf" OnDuration="60" OffDuration="60" OnPower="1" OffPower="0.5"/></workout></workout_file>', "a.zwo", "not a number"),
        (b'<workout_file><workout><SteadyState Duration="nan" Power="0.8"/></workout></workout_file>', "a.zwo", "not a number"),
        (ERG.replace(b"5\t200", b"nan\t200"), "a.erg", "expected two numbers"),
        (ERG.replace(b"5\t200", b"5\tinf"), "a.erg", "expected two numbers"),
    ],
)
def test_invalid_files_are_rejected_with_a_readable_message(data, name, message):
    with pytest.raises(InvalidWorkout, match=message):
        import_workout(data, name)


@pytest.mark.parametrize(
    "steps",
    [[], [{"step_type": "steady"}], [step("steady", 60, target_value=900)], [repeat(0, [step("steady", 60)])], [repeat(2, [repeat(2, [])])], [step("steady", 100000)]],
)
def test_editor_input_is_validated(steps):
    with pytest.raises(InvalidWorkout):
        flatten(steps)


EXPECTED_BUILTIN = {
    "builtin-recovery": 1800,
    "builtin-endurance": 3600,
    "builtin-sweetspot": 4080,
    "builtin-vo2max": 3000,
    "builtin-test-short": 300,
    "builtin-endurance-90": 5400,
    "builtin-tempo": 4620,
    "builtin-sweetspot-2x20": 4020,
    "builtin-sweetspot-surges": 4620,
    "builtin-threshold": 4020,
    "builtin-over-unders": 3900,
    "builtin-vo2max-5x5": 4380,
    "builtin-30-30": 2640,
    "builtin-40-20": 2400,
    "builtin-sprints": 3240,
    "builtin-pyramid": 3060,
    "builtin-ramp": 1860,
    "builtin-ftp-test-20": 3060,
}


def test_builtin_workouts_are_valid():
    for workout in builtin_workouts():
        assert present(workout)["total_duration"] > 0


def test_builtin_workouts_have_stable_unique_ids_and_stated_durations():
    workouts = builtin_workouts()
    assert len({w["id"] for w in workouts}) == len(workouts)
    assert {w["id"]: present(w)["total_duration"] for w in workouts} == EXPECTED_BUILTIN


def test_builtin_workouts_have_sensible_targets_and_start_and_end_easy():
    for workout in builtin_workouts():
        segments = present(workout)["segments"]
        assert all(s["duration_seconds"] > 0 for s in segments)
        assert all(s["target_type"] == "ftp_percent" and 30 <= s["target_value"] <= 250 for s in segments)
        assert segments[0]["step_type"] == "warmup" and segments[-1]["step_type"] == "cooldown"
        assert workout["name"] and workout["description"] and workout["source_format"] == "builtin"


def test_ramp_test_rises_in_one_minute_steps_from_half_to_one_and_a_half_times_ftp():
    ramp = next(w for w in builtin_workouts() if w["id"] == "builtin-ramp")
    steps = [s for s in present(ramp)["segments"] if s["step_type"] == "interval"]
    assert [s["target_value"] for s in steps] == list(range(50, 151, 5))
    assert {s["duration_seconds"] for s in steps} == {60}


def test_executor_walks_through_time_and_distance_steps_and_finishes():
    steps = [step("warmup", 10, target_value=40, target_value_end=60), step("steady", None, "watts", 200, distance_meters=100)]
    executor = WorkoutExecutor("w", "n", flatten(steps), 200)
    executor.advance(5, 40)
    assert executor.target_watts() == pytest.approx(100)
    assert executor.snapshot()["next_step"]["target_watts"] == 200
    executor.advance(5, 40)
    assert executor.index == 1
    assert executor.snapshot()["remaining_meters"] == 100
    executor.advance(10, 99)
    assert not executor.finished
    executor.advance(1, 5)
    assert executor.finished and executor.target_watts() is None
    assert executor.snapshot()["progress"] == 1.0


@pytest.mark.parametrize("encoding", ["utf-8", "utf-16", "utf-16-le", "utf-16-be"])
def test_zwo_doctype_is_rejected_in_every_encoding(encoding):
    declared = "UTF-16" if encoding.startswith("utf-16") else "UTF-8"
    text = (
        f'<?xml version="1.0" encoding="{declared}"?><!DOCTYPE workout_file [<!ENTITY a "Hello">]>'
        '<workout_file><name>&a;</name><workout><SteadyState Duration="60" Power="0.5"/></workout></workout_file>'
    )
    with pytest.raises(InvalidWorkout, match="DOCTYPE"):
        import_workout(text.encode(encoding), "a.zwo")


def test_zwo_attribute_errors_are_english_by_default():
    data = b'<workout_file><workout><SteadyState Power="0.5"/></workout></workout_file>'
    with pytest.raises(InvalidWorkout) as caught:
        import_workout(data, "x.zwo")
    assert caught.value.message == "<SteadyState> is missing the attribute Duration."
