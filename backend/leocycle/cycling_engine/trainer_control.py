from __future__ import annotations

import math


class GradeController:
    MIN_GRADE = -10.0
    MAX_GRADE = 20.0
    SMOOTHING_SECONDS = 2.0
    MIN_INTERVAL = 1.0
    DEADBAND = 0.2

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self._smoothed: float | None = None
        self._smoothed_at = 0.0
        self._sent: float | None = None
        self._sent_at = -math.inf

    def update(self, grade: float, now: float) -> float | None:
        target = min(max(grade, self.MIN_GRADE), self.MAX_GRADE)
        if self._smoothed is None:
            self._smoothed = target
        else:
            alpha = 1 - math.exp(-max(now - self._smoothed_at, 0.0) / self.SMOOTHING_SECONDS)
            self._smoothed += alpha * (target - self._smoothed)
        self._smoothed_at = now
        if now - self._sent_at < self.MIN_INTERVAL:
            return None
        value = round(self._smoothed, 1)
        if self._sent is not None and abs(value - self._sent) < self.DEADBAND:
            return None
        self._sent = value
        self._sent_at = now
        return value
