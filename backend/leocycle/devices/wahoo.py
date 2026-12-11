from __future__ import annotations

import struct

OP_UNLOCK = 0x20
OP_ERG = 0x42
OP_SIM_MODE = 0x43
OP_GRADE = 0x46


def _u16(value: float) -> int:
    return max(0, min(0xFFFF, round(value)))


def unlock() -> bytes:
    return bytes([OP_UNLOCK, 0xEE, 0xFC])


def sim_mode(mass_kg: float, crr: float = 0.004, cw: float = 0.51) -> bytes:
    return struct.pack("<BHHH", OP_SIM_MODE, _u16(mass_kg * 100), _u16(crr * 10000), _u16(cw * 1000))


def grade(percent: float) -> bytes:
    fraction = max(-1.0, min(1.0, percent / 100))
    return struct.pack("<BH", OP_GRADE, _u16((fraction + 1) * 65535 / 2))


def target_power(watts: int) -> bytes:
    return struct.pack("<BH", OP_ERG, _u16(watts))


def accepted(command: bytes, response: bytes) -> bool:
    return len(response) >= 3 and response[0] == 0x01 and response[1] == command[0] and response[2] == 0x01
