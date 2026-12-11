from __future__ import annotations

import struct
from dataclasses import dataclass


class MalformedPacket(ValueError):
    pass


def _take(data: bytes, offset: int, fmt: str) -> tuple[int, int]:
    size = struct.calcsize(fmt)
    if offset + size > len(data):
        raise MalformedPacket("packet shorter than its flags announce")
    return struct.unpack_from(fmt, data, offset)[0], offset + size


@dataclass(frozen=True)
class PowerMeasurement:
    power: int
    crank_revolutions: int | None = None
    crank_event_time: int | None = None


def parse_power(data: bytes) -> PowerMeasurement:
    flags, offset = _take(data, 0, "<H")
    power, offset = _take(data, offset, "<h")
    if flags & 0x01:
        offset += 1
    if flags & 0x04:
        offset += 2
    if flags & 0x10:
        offset += 6
    revolutions = event_time = None
    if flags & 0x20:
        revolutions, offset = _take(data, offset, "<H")
        event_time, offset = _take(data, offset, "<H")
    return PowerMeasurement(power, revolutions, event_time)


class CadenceTracker:
    STOPPED_AFTER = 3.0
    MAX_PLAUSIBLE = 250.0

    def __init__(self) -> None:
        self._last: tuple[int, int] | None = None
        self._changed_at = 0.0
        self.cadence: float | None = None

    def update(self, measurement: PowerMeasurement, now: float) -> float | None:
        revolutions, event_time = measurement.crank_revolutions, measurement.crank_event_time
        if revolutions is None or event_time is None:
            return self.cadence
        if self._last is None:
            self._last = (revolutions, event_time)
            self._changed_at = now
            return self.cadence
        delta_revolutions = (revolutions - self._last[0]) & 0xFFFF
        delta_time = (event_time - self._last[1]) & 0xFFFF
        if delta_revolutions and delta_time:
            rpm = delta_revolutions * 60 * 1024 / delta_time
            if rpm <= self.MAX_PLAUSIBLE:
                self.cadence = rpm
            self._last = (revolutions, event_time)
            self._changed_at = now
        elif now - self._changed_at >= self.STOPPED_AFTER:
            self.cadence = 0.0
        return self.cadence


@dataclass(frozen=True)
class HeartRateMeasurement:
    bpm: int | None


def parse_heart_rate(data: bytes) -> HeartRateMeasurement:
    flags, offset = _take(data, 0, "<B")
    bpm, _ = _take(data, offset, "<H" if flags & 0x01 else "<B")
    contact_supported = flags & 0x04
    contact_detected = flags & 0x02
    if bpm == 0 or (contact_supported and not contact_detected):
        return HeartRateMeasurement(None)
    return HeartRateMeasurement(bpm)


def parse_indoor_bike_power(data: bytes) -> int | None:
    flags, offset = _take(data, 0, "<H")
    if not flags & 0x0001:
        offset += 2
    for bit, size in ((0x0002, 2), (0x0004, 2), (0x0008, 2), (0x0010, 3), (0x0020, 2)):
        if flags & bit:
            offset += size
    if not flags & 0x0040:
        return None
    power, _ = _take(data, offset, "<h")
    return power


def parse_target_features(data: bytes) -> tuple[bool, bool, bool]:
    if len(data) < 8:
        raise MalformedPacket("fitness machine feature must be 8 bytes")
    targets = struct.unpack_from("<I", data, 4)[0]
    return bool(targets & (1 << 13)), bool(targets & (1 << 3)), bool(targets & (1 << 2))


def parse_power_range(data: bytes) -> tuple[int, int]:
    low, offset = _take(data, 0, "<h")
    high, _ = _take(data, offset, "<h")
    return low, high


def parse_resistance_range(data: bytes) -> tuple[float, float]:
    low, offset = _take(data, 0, "<h")
    high, _ = _take(data, offset, "<h")
    return low / 10, high / 10


OP_REQUEST_CONTROL = 0x00
OP_RESET = 0x01
OP_SET_RESISTANCE = 0x04
OP_SET_POWER = 0x05
OP_START = 0x07
OP_STOP = 0x08
OP_SET_SIMULATION = 0x11
OP_RESPONSE = 0x80

CONTROL_RESULTS = {
    0x01: "success",
    0x02: "op code not supported",
    0x03: "invalid parameter",
    0x04: "operation failed",
    0x05: "control not permitted",
}


def command_simulation(grade_percent: float, crr: float = 0.004, cw: float = 0.51, wind_ms: float = 0.0) -> bytes:
    return struct.pack(
        "<BhhBB",
        OP_SET_SIMULATION,
        round(wind_ms * 1000),
        round(min(max(grade_percent, -40.0), 40.0) * 100),
        min(max(round(crr * 10000), 0), 255),
        min(max(round(cw * 100), 0), 255),
    )


def command_target_power(watts: int) -> bytes:
    return struct.pack("<Bh", OP_SET_POWER, min(max(watts, 0), 4000))


def command_resistance(level: float) -> bytes:
    return struct.pack("<BB", OP_SET_RESISTANCE, min(max(round(level * 10), 0), 255))


def parse_control_response(data: bytes) -> tuple[int, int]:
    if len(data) < 3 or data[0] != OP_RESPONSE:
        raise MalformedPacket("not a control point response")
    return data[1], data[2]
