from __future__ import annotations

import sys
import time
from pathlib import Path

from leocycle.config import Config
from leocycle.database.db import Database
from leocycle.devices import sim
from leocycle.devices.manager import DeviceManager
from leocycle.models import ConnectionState, DeviceKind
from leocycle.ride.session import RideService
from leocycle.workouts.library import builtin_workouts

PROFILE = {
    "weight_kg": 75.0, "bike_weight_kg": 8.0, "ftp_watts": 250, "max_hr": 188, "preferred_camera": "third", "units": "metric",
    "rolling_profile": "asphalt", "aero_profile": "hoods", "max_speed_kmh": 80.0, "graphics_quality": "high",
}
RIDES = (
    ("talrunde", None, 2400, 185, 6),
    ("waldhuegel", None, 3300, 205, 4),
    ("talrunde", "builtin-sweetspot", 3500, 200, 2),
    ("panoramapass", None, 3900, 215, 1),
)


def seed(data_dir: Path) -> None:
    config = Config(data_dir=data_dir, web_dir=data_dir, simulate=True)
    database = Database(config.database_path)
    database.save_profile(PROFILE)
    now = [0.0]
    for route, workout_id, seconds, power, days_ago in RIDES:
        start = time.time() - days_ago * 86400
        now[0] = 0.0
        devices = DeviceManager(database, simulate=True)
        devices.rider.base_power = power
        service = RideService(config, database, devices, clock=lambda: now[0], wall=lambda start=start: start + now[0])
        adapters = (sim.SimPowerMeter(devices.rider, lambda: now[0]), sim.SimHeartRate(devices.rider, lambda: now[0]))
        for kind, adapter, device in zip((DeviceKind.POWER_METER, DeviceKind.HEART_RATE), adapters, sim.SIMULATED_DEVICES[1:], strict=True):
            adapter.device = device
            adapter.state = ConnectionState.CONNECTED
            devices.adapters[kind] = adapter
        workout = next((w for w in builtin_workouts() if w["id"] == workout_id), None)
        service.start(route, workout=workout)
        for _ in range(seconds * 2):
            now[0] += 0.5
            if service.ride and service.ride.executor:
                devices.rider.target_power = int(service.ride.executor.target_watts() or power)
            for adapter in adapters:
                adapter.emit()
            service.tick(0.5)
        service.finish()
    database.close()


if __name__ == "__main__":
    seed(Path(sys.argv[1]))
