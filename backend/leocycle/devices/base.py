from __future__ import annotations

import time
from abc import ABC, abstractmethod
from collections.abc import Callable

from ..models import (
    LOST,
    UNAVAILABLE,
    ConnectionState,
    DeviceKind,
    DiscoveredDevice,
    Quality,
    Reading,
    TrainerStatus,
)

STALE_AFTER = 3.0

Clock = Callable[[], float]


class Sample:
    def __init__(self, clock: Clock, low: float, high: float) -> None:
        self._clock = clock
        self._plausible = (low, high)
        self.listener: Callable[[float], None] | None = None
        self._value: float | None = None
        self._at = float("-inf")
        self._quality = Quality.UNAVAILABLE

    def set(self, value: float | None, quality: Quality = Quality.OK) -> None:
        self._at = self._clock()
        if value is not None and not self._plausible[0] <= value <= self._plausible[1]:
            self._value, self._quality = None, Quality.INVALID
            return
        self._value = value
        self._quality = quality if value is not None else Quality.UNAVAILABLE
        if value is not None and self.listener:
            self.listener(value)

    def clear(self) -> None:
        self._value = None
        self._at = float("-inf")
        self._quality = Quality.UNAVAILABLE

    def read(self, state: ConnectionState) -> Reading:
        if state in (ConnectionState.LOST, ConnectionState.CONNECTING):
            return LOST
        if state != ConnectionState.CONNECTED or self._clock() - self._at > STALE_AFTER:
            return UNAVAILABLE
        return Reading(self._value, self._quality)


class Adapter(ABC):
    kind: DeviceKind
    simulated = False

    def __init__(self, clock: Clock = time.monotonic) -> None:
        self.clock = clock
        self.state = ConnectionState.DISCONNECTED
        self.device: DiscoveredDevice | None = None
        self.on_state: Callable[[Adapter], None] = lambda adapter: None

    def _set_state(self, state: ConnectionState) -> None:
        if state != self.state:
            self.state = state
            self.on_state(self)

    @abstractmethod
    async def connect(self, device: DiscoveredDevice) -> None: ...

    @abstractmethod
    async def disconnect(self) -> None: ...


class TrainerAdapter(Adapter):
    kind = DeviceKind.TRAINER

    def __init__(self, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.status = TrainerStatus()

    @abstractmethod
    async def set_simulation_grade(
        self, grade: float, crr: float = 0.004, cw: float = 0.51, mass_kg: float | None = None
    ) -> None: ...

    @abstractmethod
    async def set_target_power(self, watts: int) -> None: ...

    @abstractmethod
    async def set_resistance(self, level: float) -> None: ...

    async def get_status(self) -> TrainerStatus:
        return self.status

    async def make_safe(self) -> None:
        if self.state == ConnectionState.CONNECTED:
            if self.status.capabilities.simulation:
                await self.set_simulation_grade(0.0)
            elif self.status.capabilities.resistance:
                await self.set_resistance(0.0)


class PowerMeterAdapter(Adapter):
    kind = DeviceKind.POWER_METER

    def __init__(self, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.power = Sample(clock, 0, 2500)
        self.cadence = Sample(clock, 0, 250)

    def get_power(self) -> Reading:
        return self.power.read(self.state)

    def get_cadence(self) -> Reading:
        return self.cadence.read(self.state)


class HeartRateAdapter(Adapter):
    kind = DeviceKind.HEART_RATE

    def __init__(self, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.heart_rate = Sample(clock, 30, 240)

    def get_heart_rate(self) -> Reading:
        return self.heart_rate.read(self.state)
