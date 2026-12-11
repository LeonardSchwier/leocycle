from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class Quality(str, Enum):
    OK = "ok"
    UNAVAILABLE = "unavailable"
    LOST = "lost"
    INVALID = "invalid"
    ESTIMATED = "estimated"


class DeviceKind(str, Enum):
    TRAINER = "trainer"
    POWER_METER = "power_meter"
    HEART_RATE = "heart_rate"


class ConnectionState(str, Enum):
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    CONNECTED = "connected"
    LOST = "lost"


@dataclass(frozen=True)
class DiscoveredDevice:
    id: str
    name: str
    kinds: tuple[DeviceKind, ...]
    service_uuids: tuple[str, ...] = ()
    rssi: int | None = None
    simulated: bool = False


@dataclass(frozen=True)
class Reading:
    value: float | None
    quality: Quality


UNAVAILABLE = Reading(None, Quality.UNAVAILABLE)
LOST = Reading(None, Quality.LOST)


@dataclass(frozen=True)
class TrainerCapabilities:
    simulation: bool = False
    target_power: bool = False
    resistance: bool = False
    power_range: tuple[int, int] | None = None
    resistance_range: tuple[float, float] | None = None


@dataclass
class TrainerStatus:
    capabilities: TrainerCapabilities = field(default_factory=TrainerCapabilities)
    reported_power: int | None = None
    has_control: bool = False
    last_error: str | None = None


class LeocycleError(Exception):
    code = "error"
    status = 400

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class DeviceError(LeocycleError):
    code = "device_error"
    status = 409


class UnsupportedFeature(DeviceError):
    code = "unsupported_feature"


class NotFound(LeocycleError):
    code = "not_found"
    status = 404


class InvalidWorkout(LeocycleError):
    code = "invalid_workout"
    status = 422


class RideError(LeocycleError):
    code = "ride_error"
    status = 409


class GarminError(LeocycleError):
    code = "garmin_error"
    status = 502
