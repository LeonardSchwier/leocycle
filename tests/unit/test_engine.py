import math

import pytest
from leocycle.cycling_engine.erg import ErgController, ResistanceErgController
from leocycle.cycling_engine.physics import RiderParams, resisting_force, step_speed
from leocycle.cycling_engine.stats import NormalizedPower, RollingAverage, heart_zone, power_zone
from leocycle.cycling_engine.trainer_control import GradeController
from leocycle.workouts.model import Segment

PARAMS = RiderParams(rider_weight_kg=75, bike_weight_kg=8)


def settle(power: float, grade: float, seconds: float = 600, speed: float = 0.0) -> float:
    for _ in range(int(seconds * 10)):
        speed = step_speed(speed, power, grade, PARAMS, 0.1)
    return speed


@pytest.mark.parametrize("power,grade", [(200, 0), (300, 5), (150, -2), (250, 8)])
def test_steady_speed_satisfies_the_power_balance(power, grade):
    speed = settle(power, grade)
    assert resisting_force(speed, grade, PARAMS) * speed == pytest.approx(power, rel=0.005)


def test_flat_road_speed_is_realistic():
    assert 30 < settle(200, 0) * 3.6 < 36


def test_no_power_slows_down_to_a_stop_and_never_goes_negative():
    speed = settle(250, 0)
    assert settle(0, 0, 5, speed) < speed
    assert settle(0, 10, 120, speed) == 0.0


def test_descent_is_capped_at_the_configured_maximum():
    assert settle(500, -20, 300) == pytest.approx(PARAMS.max_speed_ms)


def test_invalid_power_is_treated_as_none():
    assert step_speed(0, math.nan, 0, PARAMS, 1) == 0
    assert step_speed(0, -100, 0, PARAMS, 1) == 0


def test_large_time_steps_stay_stable():
    assert step_speed(0, 2000, 0, PARAMS, 10) < PARAMS.max_speed_ms


def test_grade_commands_are_limited_smoothed_and_rare():
    control = GradeController()
    assert control.update(3.0, 0.0) == 3.0
    sent = [control.update(40.0, t / 10) for t in range(1, 101)]
    values = [v for v in sent if v is not None]
    assert len(values) <= 10
    assert values == sorted(values)
    assert values[-1] <= GradeController.MAX_GRADE
    control.reset()
    assert control.update(-30, 0.0) == GradeController.MIN_GRADE
    assert control.update(-30, 5.0) is None


def drive(controller: ErgController, target: float, trainer_offset: float, seconds: int) -> list[float]:
    command, measured, history = target, target + trainer_offset, []
    for second in range(seconds):
        sent = controller.update(target, measured, float(second))
        command = sent if sent is not None else command
        measured += (command + trainer_offset - measured) * 0.4
        history.append(measured)
    return history


@pytest.mark.parametrize("offset", [-30, 25])
def test_erg_loop_removes_the_offset_between_trainer_and_power_meter_without_oscillating(offset):
    history = drive(ErgController(), 220, offset, 180)
    assert all(abs(value - 220) < 5 for value in history[-60:])
    assert max(history[-60:]) - min(history[-60:]) < 4


def test_erg_loop_commands_the_plain_target_when_the_power_meter_is_lost():
    controller = ErgController()
    drive(controller, 200, -30, 60)
    assert controller.update(200, None, 100.0) == 200


def test_erg_loop_does_not_wind_up_while_the_rider_stops():
    controller = ErgController()
    for second in range(0, 120, 2):
        sent = controller.update(200, 0, float(second))
        assert sent in (None, 200)


def test_erg_correction_is_bounded():
    controller = ErgController()
    sent = [controller.update(200, 100, float(s)) for s in range(0, 400, 2)]
    assert max(v for v in sent if v is not None) <= 250


def test_resistance_fallback_moves_in_small_steps():
    controller = ResistanceErgController()
    assert controller.update(250, 150, 0.0) == 23.0
    assert controller.update(250, 150, 1.0) is None
    assert controller.update(250, None, 4.0) is None


def test_ftp_percent_targets_match_the_specification():
    for percent, watts in ((50, 125), (75, 187.5), (90, 225), (100, 250), (120, 300)):
        segment = Segment("steady", 60, None, "ftp_percent", percent, None, "1")
        assert segment.target_watts(0, 250) == watts


def test_zones():
    assert [power_zone(w, 250) for w in (100, 180, 220, 260, 290, 360, 500)] == ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"]
    assert power_zone(None, 250) is None
    assert heart_zone(100, 200) == "HR1"
    assert heart_zone(190, 200) == "HR5"
    assert heart_zone(150, None) is None


def test_rolling_average_forgets_old_samples():
    window = RollingAverage(3)
    for second, watts in enumerate((100, 100, 100, 400, 400, 400)):
        window.add(second, watts)
    assert window.value == 400
    window.add(20, None)
    assert window.value is None


def test_normalized_power_weighs_surges():
    steady, surging = NormalizedPower(), NormalizedPower()
    for second in range(600):
        steady.add_second(200)
        surging.add_second(350 if (second // 60) % 2 else 50)
    assert steady.value == pytest.approx(200)
    assert surging.value > 230
