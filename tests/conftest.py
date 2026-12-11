from __future__ import annotations

from pathlib import Path

import pytest
from leocycle.config import Config
from leocycle.database.db import Database
from leocycle.devices import sim
from leocycle.devices.manager import DeviceManager
from leocycle.i18n import set_language
from leocycle.models import ConnectionState, DeviceKind
from leocycle.ride.session import RideService

PROFILE = {
    "weight_kg": 75.0,
    "bike_weight_kg": 8.0,
    "ftp_watts": 250,
    "max_hr": 190,
    "rolling_profile": "asphalt",
    "aero_profile": "hoods",
    "max_speed_kmh": 80.0,
}


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class Harness:
    def __init__(self, tmp_path: Path, database: Database | None = None) -> None:
        self.clock = Clock()
        self.config = Config(data_dir=tmp_path, web_dir=tmp_path / "web", simulate=True)
        self.database = database or Database(self.config.database_path)
        self.devices = DeviceManager(self.database, simulate=True)
        self.messages: list[dict] = []
        self.service = RideService(
            self.config, self.database, self.devices, self.messages.append,
            clock=self.clock, wall=lambda: 1_800_000_000 + self.clock.now,
        )
        self.trainer = self.attach(DeviceKind.TRAINER, sim.SimTrainer(self.devices.rider, self.clock), 0)
        self.trainer.status = self.trainer_status()
        self.meter = self.attach(DeviceKind.POWER_METER, sim.SimPowerMeter(self.devices.rider, self.clock), 1)
        self.heart = self.attach(DeviceKind.HEART_RATE, sim.SimHeartRate(self.devices.rider, self.clock), 2)

    @staticmethod
    def trainer_status():
        from leocycle.models import TrainerCapabilities, TrainerStatus

        return TrainerStatus(TrainerCapabilities(True, True, True), has_control=True)

    def attach(self, kind, adapter, index):
        adapter.on_state = self.devices._changed
        adapter.device = sim.SIMULATED_DEVICES[index]
        self.devices.adapters[kind] = adapter
        adapter._set_state(ConnectionState.CONNECTED)
        return adapter

    def advance(self, seconds: float, step: float = 0.1, clients: int = 1) -> None:
        for _ in range(round(seconds / step)):
            self.clock.now += step
            for adapter in (self.meter, self.heart):
                if adapter.state == ConnectionState.CONNECTED:
                    adapter.emit()
            self.service.tick(step, clients)

    def of_type(self, kind: str) -> list[dict]:
        return [m for m in self.messages if m["type"] == kind]


@pytest.fixture(autouse=True)
def english():
    set_language("en")
    yield
    set_language("en")


@pytest.fixture
def harness(tmp_path: Path) -> Harness:
    made = Harness(tmp_path)
    made.database.save_profile(PROFILE)
    return made
