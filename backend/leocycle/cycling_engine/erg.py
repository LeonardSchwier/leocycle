from __future__ import annotations

import math


class ErgController:
    INTERVAL = 2.0
    KP = 0.3
    KI = 0.08
    DEADBAND_W = 3.0
    CORRECTION_LIMIT = 0.25
    MIN_ENGAGED_FRACTION = 0.4

    def __init__(self, minimum_w: int = 30, maximum_w: int = 1000) -> None:
        self.minimum_w = minimum_w
        self.maximum_w = maximum_w
        self.reset()

    def reset(self) -> None:
        self._integral = 0.0
        self._at = -math.inf
        self._target: float | None = None
        self._sent: int | None = None

    def update(self, target_w: float, measured_w: float | None, now: float) -> int | None:
        target_changed = self._target is None or abs(target_w - self._target) >= 1
        if not target_changed and now - self._at < self.INTERVAL:
            return None
        elapsed = self.INTERVAL if not math.isfinite(self._at) else min(now - self._at, 2 * self.INTERVAL)
        self._target = target_w
        self._at = now
        if measured_w is None:
            self._integral = 0.0
            return self._emit(target_w)
        error = target_w - measured_w
        limit = self.CORRECTION_LIMIT * target_w
        pedalling = measured_w >= self.MIN_ENGAGED_FRACTION * target_w
        if pedalling and not target_changed and abs(error) > self.DEADBAND_W:
            self._integral = min(max(self._integral + self.KI * error * elapsed, -limit), limit)
        proportional = self.KP * error if pedalling and not target_changed else 0.0
        correction = min(max(proportional + self._integral, -limit), limit)
        return self._emit(target_w + correction)

    def _emit(self, watts: float) -> int | None:
        value = int(round(min(max(watts, self.minimum_w), self.maximum_w)))
        if self._sent is not None and abs(value - self._sent) < 2:
            return None
        self._sent = value
        return value


class ResistanceErgController:
    INTERVAL = 2.0
    GAIN = 0.03
    MAX_STEP = 3.0
    DEADBAND_W = 5.0

    def __init__(self, start_level: float = 20.0) -> None:
        self.start_level = start_level
        self.reset()

    def reset(self) -> None:
        self.level = self.start_level
        self._at = -math.inf
        self._sent: float | None = None

    def update(self, target_w: float, measured_w: float | None, now: float) -> float | None:
        if now - self._at < self.INTERVAL:
            return None
        self._at = now
        if measured_w is not None and measured_w >= 0.4 * target_w:
            error = target_w - measured_w
            if abs(error) > self.DEADBAND_W:
                step = min(max(self.GAIN * error, -self.MAX_STEP), self.MAX_STEP)
                self.level = min(max(self.level + step, 0.0), 100.0)
        value = round(self.level, 1)
        if value == self._sent:
            return None
        self._sent = value
        return value
