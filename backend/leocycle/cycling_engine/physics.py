from __future__ import annotations

import math
from dataclasses import dataclass

GRAVITY = 9.80665
AIR_DENSITY = 1.225
LOW_SPEED_FLOOR = 1.0
MAX_DRIVE_FRACTION_OF_WEIGHT = 0.5
MAX_STEP_SECONDS = 0.05

ROLLING_PROFILES = {"asphalt": 0.004, "rough_asphalt": 0.006, "gravel": 0.008}
AERO_PROFILES = {"drops": 0.30, "hoods": 0.35, "upright": 0.40}


@dataclass(frozen=True)
class RiderParams:
    rider_weight_kg: float
    bike_weight_kg: float
    crr: float = ROLLING_PROFILES["asphalt"]
    cda: float = AERO_PROFILES["hoods"]
    max_speed_ms: float = 80 / 3.6

    @property
    def mass(self) -> float:
        return self.rider_weight_kg + self.bike_weight_kg


def resisting_force(speed: float, grade_percent: float, params: RiderParams) -> float:
    theta = math.atan(grade_percent / 100)
    weight = params.mass * GRAVITY
    rolling = params.crr * weight * math.cos(theta)
    aero = 0.5 * AIR_DENSITY * params.cda * speed * speed
    gravity = weight * math.sin(theta)
    return rolling + aero + gravity


def step_speed(speed: float, power_w: float, grade_percent: float, params: RiderParams, dt: float) -> float:
    if not math.isfinite(power_w) or power_w < 0:
        power_w = 0.0
    speed = min(max(speed, 0.0), params.max_speed_ms)
    remaining = max(dt, 0.0)
    while remaining > 1e-9:
        h = min(remaining, MAX_STEP_SECONDS)
        drive = min(
            power_w / max(speed, LOW_SPEED_FLOOR),
            MAX_DRIVE_FRACTION_OF_WEIGHT * params.mass * GRAVITY,
        )
        acceleration = (drive - resisting_force(speed, grade_percent, params)) / params.mass
        speed = min(max(speed + acceleration * h, 0.0), params.max_speed_ms)
        remaining -= h
    return speed
