from __future__ import annotations

import asyncio
import math
import random
import time

from ..i18n import tr
from ..models import (
    ConnectionState,
    DeviceError,
    DeviceKind,
    DiscoveredDevice,
    TrainerCapabilities,
    TrainerStatus,
)
from .base import Adapter, Clock, HeartRateAdapter, PowerMeterAdapter, TrainerAdapter


class SimulatedRider:
    def __init__(self) -> None:
        self.base_power = 180.0
        self.grade = 0.0
        self.target_power: int | None = None
        self.heart_rate = 95.0
        self.random = random.Random(1)

    def power(self, now: float) -> float:
        wanted = self.target_power if self.target_power is not None else self.base_power + 6 * max(self.grade, -5)
        wobble = 8 * math.sin(now / 3.0) + self.random.uniform(-5, 5)
        return max(wanted + wobble, 0.0) if self.base_power > 0 else 0.0


SIMULATED_DEVICES = (
    DiscoveredDevice("sim:trainer", "Simulierter Trainer", (DeviceKind.TRAINER,), simulated=True),
    DiscoveredDevice("sim:power", "Simulierter Powermeter", (DeviceKind.POWER_METER,), simulated=True),
    DiscoveredDevice("sim:heart", "Simulierter Pulsgurt", (DeviceKind.HEART_RATE,), simulated=True),
)


class SimulatedAdapter(Adapter):
    simulated = True
    _task: asyncio.Task | None = None

    async def _start(self, device: DiscoveredDevice) -> None:
        self.device = device
        self._set_state(ConnectionState.CONNECTED)
        self._task = asyncio.create_task(self._run())

    async def _run(self) -> None:
        while True:
            if self.state == ConnectionState.CONNECTED:
                self.emit()
            await asyncio.sleep(0.25)

    async def disconnect(self) -> None:
        if self._task:
            self._task.cancel()
        self._set_state(ConnectionState.DISCONNECTED)

    def drop(self) -> None:
        self._set_state(ConnectionState.LOST)

    def emit(self) -> None:
        pass


class SimTrainer(SimulatedAdapter, TrainerAdapter):
    def __init__(self, rider: SimulatedRider, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.rider = rider
        self.commands: list[tuple[str, float]] = []
        self.fail_commands = False

    async def connect(self, device: DiscoveredDevice) -> None:
        self.status = TrainerStatus(
            TrainerCapabilities(True, True, True, (0, 2000), (0.0, 100.0)), has_control=True
        )
        await self._start(device)

    def _record(self, name: str, value: float) -> None:
        if self.fail_commands or self.state != ConnectionState.CONNECTED:
            raise DeviceError(tr("The trainer is not connected."))
        self.commands.append((name, value))
        del self.commands[:-200]

    async def set_simulation_grade(
        self, grade: float, crr: float = 0.004, cw: float = 0.51, mass_kg: float | None = None
    ) -> None:
        self._record("grade", grade)
        self.rider.grade = grade
        self.rider.target_power = None

    async def set_target_power(self, watts: int) -> None:
        self._record("power", watts)
        self.rider.target_power = watts

    async def set_resistance(self, level: float) -> None:
        self._record("resistance", level)


class SimPowerMeter(SimulatedAdapter, PowerMeterAdapter):
    def __init__(self, rider: SimulatedRider, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.rider = rider

    async def connect(self, device: DiscoveredDevice) -> None:
        await self._start(device)
        self.emit()

    def emit(self) -> None:
        power = round(self.rider.power(self.clock()))
        self.power.set(power)
        self.cadence.set(round(88 + 4 * math.sin(self.clock() / 5)) if power else 0)


class SimHeartRate(SimulatedAdapter, HeartRateAdapter):
    def __init__(self, rider: SimulatedRider, clock: Clock = time.monotonic) -> None:
        super().__init__(clock)
        self.rider = rider

    async def connect(self, device: DiscoveredDevice) -> None:
        await self._start(device)
        self.emit()

    def emit(self) -> None:
        wanted = 90 + 0.32 * self.rider.power(self.clock())
        self.rider.heart_rate += (wanted - self.rider.heart_rate) * 0.01
        self.heart_rate.set(round(self.rider.heart_rate))
