from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from ..i18n import tr
from ..models import InvalidWorkout

STEP_TYPES = ("warmup", "cooldown", "steady", "interval", "recovery", "repeat")
TARGET_TYPES = ("watts", "ftp_percent", "none")
MAX_SEGMENTS = 2000
ASSUMED_WATTS_PER_KG = 2.0
MAX_SECONDS = 12 * 3600
LIMITS = {"watts": 2000.0, "ftp_percent": 400.0}


def assumed_ftp(weight_kg: float) -> int:
    return round(ASSUMED_WATTS_PER_KG * weight_kg / 5) * 5


@dataclass(frozen=True)
class Segment:
    step_type: str
    duration_seconds: float | None
    distance_meters: float | None
    target_type: str
    target_value: float | None
    target_value_end: float | None
    label: str

    def target_watts(self, progress: float, ftp: float) -> float | None:
        if self.target_type == "none" or self.target_value is None:
            return None
        end = self.target_value if self.target_value_end is None else self.target_value_end
        value = self.target_value + (end - self.target_value) * min(max(progress, 0.0), 1.0)
        return value if self.target_type == "watts" else value / 100 * ftp


def step(
    step_type: str,
    duration_seconds: float | None = None,
    target_type: str = "ftp_percent",
    target_value: float | None = None,
    target_value_end: float | None = None,
    distance_meters: float | None = None,
) -> dict:
    return {
        "step_type": step_type,
        "duration_seconds": duration_seconds,
        "distance_meters": distance_meters,
        "target_type": target_type if target_value is not None else "none",
        "target_value": target_value,
        "target_value_end": target_value_end,
    }


def repeat(count: int, steps: list[dict]) -> dict:
    return {"step_type": "repeat", "repeat_count": count, "steps": steps}


def _number(value: Any, what: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or not low <= value <= high:
        raise InvalidWorkout(tr("{what} must be between {low} and {high} (is: {value}).", what=what, low=f"{low:g}", high=f"{high:g}", value=repr(value)))
    return float(value)


def _leaf(raw: dict, position: str) -> Segment:
    kind = raw.get("step_type")
    if kind not in STEP_TYPES or kind == "repeat":
        raise InvalidWorkout(tr("Step {step}: unknown step type {kind}.", step=position, kind=repr(kind)))
    duration, distance = raw.get("duration_seconds"), raw.get("distance_meters")
    if (duration is None) == (distance is None):
        raise InvalidWorkout(tr("Step {step}: give exactly one of duration or distance.", step=position))
    if duration is not None:
        duration = _number(duration, tr("Step {step}: duration in seconds", step=position), 1, MAX_SECONDS)
    else:
        distance = _number(distance, tr("Step {step}: distance in metres", step=position), 10, 500_000)
    target_type = raw.get("target_type", "none")
    if target_type not in TARGET_TYPES:
        raise InvalidWorkout(tr("Step {step}: unknown target type {kind}.", step=position, kind=repr(target_type)))
    value = end = None
    if target_type != "none":
        value = _number(raw.get("target_value"), tr("Step {step}: power target", step=position), 1, LIMITS[target_type])
        if raw.get("target_value_end") is not None:
            end = _number(raw["target_value_end"], tr("Step {step}: end target", step=position), 1, LIMITS[target_type])
    return Segment(kind, duration, distance, target_type, value, end, position)


def flatten(steps: Any) -> list[Segment]:
    if not isinstance(steps, list) or not steps:
        raise InvalidWorkout(tr("The workout has no steps."))
    segments: list[Segment] = []
    for index, raw in enumerate(steps, 1):
        if not isinstance(raw, dict):
            raise InvalidWorkout(tr("Step {step} is invalid.", step=index))
        if raw.get("step_type") == "repeat":
            count = int(_number(raw.get("repeat_count"), tr("Step {step}: repetitions", step=index), 1, 100))
            children = raw.get("steps")
            if not isinstance(children, list) or not children or not all(isinstance(c, dict) for c in children):
                raise InvalidWorkout(tr("Step {step}: repeat without valid steps.", step=index))
            inner = [_leaf(child, f"{index}.{i}") for i, child in enumerate(children, 1)]
            for round_number in range(1, count + 1):
                segments.extend(
                    Segment(**{**asdict(s), "label": f"{round_number}/{count}"}) for s in inner
                )
        else:
            segments.append(_leaf(raw, str(index)))
        if len(segments) > MAX_SEGMENTS:
            raise InvalidWorkout(tr("The workout has too many steps."))
    if sum(s.duration_seconds or 0 for s in segments) > MAX_SECONDS:
        raise InvalidWorkout(tr("The workout is longer than 12 hours."))
    return segments


def total_duration(segments: list[Segment]) -> float | None:
    if any(s.duration_seconds is None for s in segments):
        return None
    return sum(s.duration_seconds or 0 for s in segments)


def present(workout: dict) -> dict:
    segments = flatten(workout["steps"])
    return {
        **workout,
        "total_duration": total_duration(segments),
        "total_steps": len(segments),
        "segments": [asdict(s) for s in segments],
    }
