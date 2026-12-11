from leocycle.activities.ftp import estimate_ftp
from leocycle.workouts.library import builtin_workouts

WORKOUTS = {w["id"]: w for w in builtin_workouts()}


def activity(workout_id, **changes):
    workout = WORKOUTS[workout_id]
    return {"status": "completed", "simulated": False, "workout_id": workout_id, "workout_steps": workout["steps"], **changes}


def record(index, power, trainer=None, quality="ok"):
    return {"step_index": index, "power": power, "trainer_power": trainer, "data_quality": {"power": quality}}


def ramp_records(steps_ridden, ftp=300, **options):
    records = [record(0, 150) for _ in range(300)]
    for step in range(steps_ridden):
        watts = round(ftp * (0.5 + 0.05 * step))
        records += [record(1 + step, watts, **options) for _ in range(60)]
    return records


def test_ramp_stopped_early_uses_three_quarters_of_the_best_minute():
    result = estimate_ftp(activity("builtin-ramp"), ramp_records(14))
    assert result == {"test": "ramp", "watts": round(0.75 * 345), "basis_watts": 345, "reason": None}


def test_ramp_needs_ten_steps():
    assert estimate_ftp(activity("builtin-ramp"), ramp_records(9))["reason"] == "too_short"
    assert estimate_ftp(activity("builtin-ramp"), ramp_records(10))["watts"] == round(0.75 * 285)


def test_ramp_best_minute_can_straddle_two_steps():
    records = ramp_records(12, ftp=200)
    best = max(sum(r["power"] for r in records[start : start + 60]) / 60 for start in range(300, len(records) - 59))
    assert estimate_ftp(activity("builtin-ramp"), records)["basis_watts"] == round(best)


def test_ramp_with_too_many_power_gaps_gives_no_suggestion():
    records = ramp_records(14)
    for index in range(310, 370):
        records[index] = record(records[index]["step_index"], None, quality="lost")
    result = estimate_ftp(activity("builtin-ramp"), records)
    assert result["watts"] is None and result["reason"] == "gaps"


def test_a_few_lost_seconds_are_tolerated():
    records = ramp_records(14)
    for index in (700, 701):
        records[index] = record(records[index]["step_index"], None, quality="lost")
    assert estimate_ftp(activity("builtin-ramp"), records)["watts"] == round(0.75 * 345)


def test_trainer_power_is_ignored():
    records = ramp_records(14, trainer=999)
    assert estimate_ftp(activity("builtin-ramp"), records)["basis_watts"] == 345
    without_meter = [record(r["step_index"], None, trainer=400, quality="unavailable") for r in records]
    assert estimate_ftp(activity("builtin-ramp"), without_meter)["watts"] is None


def test_simulated_rides_get_no_suggestion():
    flagged = estimate_ftp(activity("builtin-ramp", simulated=True), ramp_records(14))
    estimated = estimate_ftp(activity("builtin-ramp"), ramp_records(14, quality="estimated"))
    assert flagged == estimated == {"test": "ramp", "watts": None, "basis_watts": None, "reason": "simulated"}


def twenty_records(effort_seconds=1200, watts=300):
    return [record(0, 120) for _ in range(600)] + [record(8, watts) for _ in range(effort_seconds)] + [record(9, 100) for _ in range(60)]


def test_twenty_minute_test_takes_95_percent_of_the_effort_average():
    result = estimate_ftp(activity("builtin-ftp-test-20"), twenty_records())
    assert result == {"test": "twenty", "watts": 285, "basis_watts": 300, "reason": None}


def test_twenty_minute_test_ignores_trainer_power_and_other_steps():
    records = [{**r, "trainer_power": 900} for r in twenty_records()]
    assert estimate_ftp(activity("builtin-ftp-test-20"), records)["basis_watts"] == 300


def test_twenty_minute_test_must_be_completed():
    result = estimate_ftp(activity("builtin-ftp-test-20"), twenty_records(effort_seconds=1000))
    assert result["watts"] is None and result["reason"] == "not_completed"


def test_twenty_minute_test_with_gaps_gives_no_suggestion():
    records = twenty_records()
    for index in range(700, 800):
        records[index] = record(8, None, quality="lost")
    assert estimate_ftp(activity("builtin-ftp-test-20"), records)["reason"] == "gaps"


def test_twenty_minute_test_in_simulation_gets_no_suggestion():
    result = estimate_ftp(activity("builtin-ftp-test-20", simulated=True), twenty_records())
    assert result["reason"] == "simulated"


def test_other_workouts_and_unfinished_rides_have_no_estimate():
    assert estimate_ftp(activity("builtin-endurance"), []) is None
    assert estimate_ftp(activity("builtin-ramp", status="recording"), ramp_records(14)) is None


def test_estimates_outside_the_profile_range_are_refused():
    result = estimate_ftp(activity("builtin-ramp"), ramp_records(14, ftp=40))
    assert result["watts"] is None and result["reason"] == "out_of_range"
