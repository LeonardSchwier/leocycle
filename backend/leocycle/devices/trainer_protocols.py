from __future__ import annotations

from typing import Any

from ..i18n import tr
from ..models import TrainerCapabilities, UnsupportedFeature
from . import parsers, uuids, wahoo

DEFAULT_MASS_KG = 83.0


class FtmsProtocol:
    control = uuids.FTMS_CONTROL_POINT

    def __init__(self) -> None:
        self.capabilities = TrainerCapabilities()

    async def read_capabilities(self, client: Any) -> TrainerCapabilities:
        simulation, target_power, resistance = parsers.parse_target_features(
            bytes(await client.read_gatt_char(uuids.FTMS_FEATURE))
        )
        power_range = resistance_range = None
        if target_power and client.services.get_characteristic(uuids.POWER_RANGE):
            power_range = parsers.parse_power_range(bytes(await client.read_gatt_char(uuids.POWER_RANGE)))
        if resistance and client.services.get_characteristic(uuids.RESISTANCE_RANGE):
            resistance_range = parsers.parse_resistance_range(
                bytes(await client.read_gatt_char(uuids.RESISTANCE_RANGE))
            )
        self.capabilities = TrainerCapabilities(simulation, target_power, resistance, power_range, resistance_range)
        return self.capabilities

    def parse_response(self, data: bytes) -> tuple[int, str | None]:
        opcode, result = parsers.parse_control_response(data)
        return opcode, None if result == 0x01 else parsers.CONTROL_RESULTS.get(result, f"code {result}")

    def start(self) -> list[bytes]:
        return [bytes([parsers.OP_REQUEST_CONTROL]), bytes([parsers.OP_START])]

    def stop(self) -> list[bytes]:
        return [bytes([parsers.OP_STOP, 0x01])]

    def simulation(self, grade: float, crr: float, cw: float, mass_kg: float | None) -> list[bytes]:
        return [parsers.command_simulation(grade, crr, cw)]

    def target_power(self, watts: int) -> list[bytes]:
        if bounds := self.capabilities.power_range:
            watts = min(max(watts, bounds[0]), bounds[1])
        return [parsers.command_target_power(watts)]

    def resistance(self, level: float) -> list[bytes]:
        if bounds := self.capabilities.resistance_range:
            level = bounds[0] + (bounds[1] - bounds[0]) * min(max(level, 0.0), 100.0) / 100
        return [parsers.command_resistance(level)]

    def forget(self) -> None:
        return None


class WahooProtocol:
    control = uuids.WAHOO_CONTROL

    def __init__(self) -> None:
        self._mass_kg = DEFAULT_MASS_KG
        self._simulation: bytes | None = None

    async def read_capabilities(self, client: Any) -> TrainerCapabilities:
        return TrainerCapabilities(simulation=True, target_power=True, resistance=False)

    def parse_response(self, data: bytes) -> tuple[int, str | None]:
        if len(data) < 3 or data[0] != 0x01:
            raise parsers.MalformedPacket("not a Wahoo response")
        return data[1], None if data[2] == 0x01 else f"code {data[2]}"

    def start(self) -> list[bytes]:
        return []

    def stop(self) -> list[bytes]:
        return []

    def simulation(self, grade: float, crr: float, cw: float, mass_kg: float | None) -> list[bytes]:
        self._mass_kg = mass_kg or self._mass_kg
        settings = wahoo.sim_mode(self._mass_kg, crr, cw)
        commands = [] if settings == self._simulation else [settings]
        self._simulation = settings
        return [*commands, wahoo.grade(grade)]

    def target_power(self, watts: int) -> list[bytes]:
        self._simulation = None
        return [wahoo.target_power(watts)]

    def resistance(self, level: float) -> list[bytes]:
        raise UnsupportedFeature(tr("Direct resistance is not verified for the Wahoo protocol."))

    def forget(self) -> None:
        self._simulation = None


TrainerProtocol = FtmsProtocol | WahooProtocol
