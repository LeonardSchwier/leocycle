import tracemalloc
from pathlib import Path

from leocycle.fit.export import validate_activity
from leocycle.workouts.model import repeat, step


def test_a_ninety_minute_workout_stays_flat_in_memory_and_exports(harness):
    workout = {"id": "builtin-long", "name": "Long", "steps": [repeat(45, [step("interval", 60, target_value=95), step("recovery", 60, target_value=55)])]}
    harness.service.start("panoramapass", workout=workout, erg=True)
    harness.advance(600, step=0.25)
    tracemalloc.start()
    baseline = tracemalloc.get_traced_memory()[0]
    harness.messages.clear()
    for _ in range(48):
        harness.advance(100, step=0.25)
        harness.messages.clear()
    grown = tracemalloc.get_traced_memory()[0] - baseline
    tracemalloc.stop()
    activity = harness.service.finish()
    assert grown < 2_000_000
    assert activity["duration_seconds"] == 5400
    assert len(validate_activity(Path(activity["fit_file_path"]).read_bytes())["record_mesgs"]) == 5400
