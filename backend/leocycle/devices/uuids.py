from __future__ import annotations


def short(value: int) -> str:
    return f"{value:08x}-0000-1000-8000-00805f9b34fb"


FTMS_SERVICE = short(0x1826)
CYCLING_POWER_SERVICE = short(0x1818)
HEART_RATE_SERVICE = short(0x180D)

FTMS_FEATURE = short(0x2ACC)
INDOOR_BIKE_DATA = short(0x2AD2)
RESISTANCE_RANGE = short(0x2AD6)
POWER_RANGE = short(0x2AD8)
FTMS_CONTROL_POINT = short(0x2AD9)
POWER_MEASUREMENT = short(0x2A63)
HEART_RATE_MEASUREMENT = short(0x2A37)

WAHOO_CONTROL_UNVERIFIED = "a026e005-0a7d-4ab3-97fa-f1500f9feb8b"
