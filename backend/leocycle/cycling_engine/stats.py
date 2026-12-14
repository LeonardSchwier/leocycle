from __future__ import annotations

from collections import deque

KJ_PER_KCAL = 4.184
GROSS_EFFICIENCY = 0.24
KCAL_PER_KJ = 1 / (KJ_PER_KCAL * GROSS_EFFICIENCY)

POWER_ZONES = ((55, "Z1"), (75, "Z2"), (90, "Z3"), (105, "Z4"), (120, "Z5"), (150, "Z6"))
HEART_ZONES = ((60, "HR1"), (70, "HR2"), (80, "HR3"), (90, "HR4"))


def power_zone(power: float | None, ftp: float | None) -> str | None:
    if power is None or ftp is None or ftp <= 0:
        return None
    percent = power / ftp * 100
    return next((name for upper, name in POWER_ZONES if percent <= upper), "Z7")


def heart_zone(bpm: float | None, max_hr: float | None) -> str | None:
    if bpm is None or not max_hr:
        return None
    percent = bpm / max_hr * 100
    return next((name for upper, name in HEART_ZONES if percent < upper), "HR5")


class RollingAverage:
    def __init__(self, seconds: float) -> None:
        self.seconds = seconds
        self._samples: deque[tuple[float, float]] = deque()

    def add(self, now: float, value: float | None) -> None:
        if value is not None:
            self._samples.append((now, value))
        while self._samples and now - self._samples[0][0] >= self.seconds:
            self._samples.popleft()

    @property
    def value(self) -> float | None:
        if not self._samples:
            return None
        return sum(v for _, v in self._samples) / len(self._samples)


class Totals:
    def __init__(self) -> None:
        self.count = 0
        self.total = 0.0
        self.maximum: float | None = None

    def add(self, value: float | None) -> None:
        if value is None:
            return
        self.count += 1
        self.total += value
        self.maximum = value if self.maximum is None else max(self.maximum, value)

    @property
    def average(self) -> float | None:
        return self.total / self.count if self.count else None


class NormalizedPower:
    WINDOW = 30

    def __init__(self) -> None:
        self._window: deque[float] = deque(maxlen=self.WINDOW)
        self._fourth_sum = 0.0
        self._count = 0

    def add_second(self, watts: float | None) -> None:
        if watts is None:
            return
        self._window.append(watts)
        if len(self._window) == self.WINDOW:
            self._fourth_sum += (sum(self._window) / self.WINDOW) ** 4
            self._count += 1

    @property
    def value(self) -> float | None:
        if not self._count:
            return None
        return (self._fourth_sum / self._count) ** 0.25
