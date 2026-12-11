from __future__ import annotations

from ..workouts.model import flatten

RAMP_ID = "builtin-ramp"
TWENTY_ID = "builtin-ftp-test-20"
RAMP_SHARE = 0.75
TWENTY_SHARE = 0.95
RAMP_WINDOW = 60
RAMP_MIN_SECONDS = 595
TWENTY_SECONDS = 1200
TWENTY_MIN_SECONDS = 1195
MIN_OK_SHARE = 0.95
FTP_RANGE = (50, 600)
FINISHED = ("completed", "incomplete")


def _result(test: str, reason: str | None = None, watts: int | None = None, basis: int | None = None) -> dict:
    return {"test": test, "watts": watts, "basis_watts": basis, "reason": reason}


def _measured(record: dict) -> float | None:
    power = record.get("power")
    quality = (record.get("data_quality") or {}).get("power")
    return float(power) if power is not None and quality == "ok" else None


def _best_window(powers: list[float | None], size: int) -> float | None:
    needed = size * MIN_OK_SHARE
    best: float | None = None
    for start in range(len(powers) - size + 1):
        window = [p for p in powers[start : start + size] if p is not None]
        if len(window) >= needed:
            average = sum(window) / len(window)
            best = average if best is None else max(best, average)
    return best


def _simulated(activity: dict, records: list[dict]) -> bool:
    return bool(activity.get("simulated")) or any((r.get("data_quality") or {}).get("power") == "estimated" for r in records)


def _in_range(test: str, watts: int, basis: int) -> dict:
    if not FTP_RANGE[0] <= watts <= FTP_RANGE[1]:
        return _result(test, "out_of_range")
    return _result(test, None, watts, basis)


def _ramp(activity: dict, records: list[dict]) -> dict:
    steps = flatten(activity["workout_steps"])
    efforts = {i for i, s in enumerate(steps) if s.step_type == "interval"}
    ridden = [r for r in records if r.get("step_index") in efforts]
    if len(ridden) < RAMP_MIN_SECONDS:
        return _result("ramp", "too_short")
    powers = [_measured(r) for r in ridden]
    if sum(p is not None for p in powers) < len(powers) * MIN_OK_SHARE:
        return _result("ramp", "gaps")
    best = _best_window(powers, RAMP_WINDOW)
    if best is None:
        return _result("ramp", "gaps")
    return _in_range("ramp", round(best * RAMP_SHARE), round(best))


def _twenty(activity: dict, records: list[dict]) -> dict:
    steps = flatten(activity["workout_steps"])
    effort = next((i for i, s in enumerate(steps) if s.step_type == "interval" and s.duration_seconds == TWENTY_SECONDS), None)
    ridden = [r for r in records if effort is not None and r.get("step_index") == effort]
    if len(ridden) < TWENTY_MIN_SECONDS:
        return _result("twenty", "not_completed")
    measured = [p for p in (_measured(r) for r in ridden) if p is not None]
    if len(measured) < len(ridden) * MIN_OK_SHARE:
        return _result("twenty", "gaps")
    average = sum(measured) / len(measured)
    return _in_range("twenty", round(average * TWENTY_SHARE), round(average))


def estimate_ftp(activity: dict, records: list[dict]) -> dict | None:
    if activity.get("status") not in FINISHED or not activity.get("workout_steps"):
        return None
    test = {RAMP_ID: "ramp", TWENTY_ID: "twenty"}.get(activity.get("workout_id") or "")
    if test is None:
        return None
    if _simulated(activity, records):
        return _result(test, "simulated")
    return _ramp(activity, records) if test == "ramp" else _twenty(activity, records)
