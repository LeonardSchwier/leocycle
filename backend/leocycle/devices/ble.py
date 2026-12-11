from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from bleak import BleakClient, BleakScanner
from bleak.exc import BleakError

from ..models import (
    ConnectionState,
    DeviceError,
    DeviceKind,
    DiscoveredDevice,
    TrainerCapabilities,
    TrainerStatus,
    UnsupportedFeature,
)
from . import parsers, uuids
from .base import Adapter, HeartRateAdapter, PowerMeterAdapter, TrainerAdapter

log = logging.getLogger(__name__)

BLE_ERRORS = (BleakError, OSError, TimeoutError, EOFError)

KIND_BY_SERVICE = {
    uuids.FTMS_SERVICE: DeviceKind.TRAINER,
    uuids.CYCLING_POWER_SERVICE: DeviceKind.POWER_METER,
    uuids.HEART_RATE_SERVICE: DeviceKind.HEART_RATE,
}


async def scan(seconds: float = 6.0) -> list[DiscoveredDevice]:
    try:
        found = await BleakScanner.discover(timeout=seconds, return_adv=True)
    except Exception as exc:
        raise DeviceError(
            "Bluetooth-Suche fehlgeschlagen. Ist Bluetooth eingeschaltet und der Dienst aktiv? "
            f"({type(exc).__name__}: {exc})"
        ) from exc
    devices = []
    for ble_device, advertisement in found.values():
        services = tuple(s.lower() for s in advertisement.service_uuids)
        kinds = tuple(kind for service, kind in KIND_BY_SERVICE.items() if service in services)
        name = advertisement.local_name or ble_device.name or ""
        if "KICKR" in name.upper() and DeviceKind.TRAINER not in kinds:
            kinds = (DeviceKind.TRAINER, *kinds)
        if DeviceKind.TRAINER in kinds:
            kinds = tuple(kind for kind in kinds if kind != DeviceKind.POWER_METER)
        if kinds:
            devices.append(
                DiscoveredDevice(ble_device.address, name or ble_device.address, kinds, services, advertisement.rssi)
            )
    return sorted(devices, key=lambda d: -(d.rssi or -999))


class BleConnection:
    def __init__(self, adapter: Adapter) -> None:
        self.adapter = adapter
        self.client: BleakClient | None = None
        self._closing = False

    async def open(self, device: DiscoveredDevice, setup: Callable[[BleakClient], Awaitable[None]]) -> None:
        await self.close()
        self._closing = False
        self.adapter.device = device
        self.adapter._set_state(ConnectionState.CONNECTING)
        try:
            found = await BleakScanner.find_device_by_address(device.id, timeout=10.0)
            if found is None:
                raise DeviceError(f"{device.name} wurde nicht gefunden. Gerät aufwecken und erneut versuchen.")
            self.client = BleakClient(found, disconnected_callback=self._lost)
            await self.client.connect()
            await setup(self.client)
        except DeviceError:
            await self.close()
            raise
        except Exception as exc:
            await self.close()
            raise DeviceError(f"Verbindung zu {device.name} fehlgeschlagen: {exc}") from exc
        self.adapter._set_state(ConnectionState.CONNECTED)

    def _lost(self, client: BleakClient) -> None:
        if not self._closing and client is self.client and self.adapter.state == ConnectionState.CONNECTED:
            self.adapter._set_state(ConnectionState.LOST)

    async def close(self) -> None:
        self._closing = True
        client, self.client = self.client, None
        if client is not None:
            with contextlib.suppress(*BLE_ERRORS):
                await client.disconnect()
        self.adapter._set_state(ConnectionState.DISCONNECTED)


def _require(client: BleakClient, characteristic: str, message: str) -> None:
    if client.services.get_characteristic(characteristic) is None:
        raise UnsupportedFeature(message)


class BlePowerMeter(PowerMeterAdapter):
    def __init__(self) -> None:
        super().__init__()
        self._link = BleConnection(self)
        self._cadence = parsers.CadenceTracker()

    async def connect(self, device: DiscoveredDevice) -> None:
        self._cadence = parsers.CadenceTracker()
        self.power.clear()
        self.cadence.clear()
        await self._link.open(device, self._setup)

    async def _setup(self, client: BleakClient) -> None:
        _require(client, uuids.POWER_MEASUREMENT, "Dieses Gerät bietet keinen Cycling Power Service.")
        await client.start_notify(uuids.POWER_MEASUREMENT, self._notified)

    def _notified(self, _: Any, data: bytearray) -> None:
        try:
            measurement = parsers.parse_power(bytes(data))
        except parsers.MalformedPacket:
            log.warning("ignored malformed power packet")
            return
        self.power.set(max(measurement.power, 0))
        cadence = self._cadence.update(measurement, self.clock())
        if cadence is not None:
            self.cadence.set(round(cadence))

    async def disconnect(self) -> None:
        await self._link.close()


class BleHeartRate(HeartRateAdapter):
    def __init__(self) -> None:
        super().__init__()
        self._link = BleConnection(self)

    async def connect(self, device: DiscoveredDevice) -> None:
        self.heart_rate.clear()
        await self._link.open(device, self._setup)

    async def _setup(self, client: BleakClient) -> None:
        _require(client, uuids.HEART_RATE_MEASUREMENT, "Dieses Gerät bietet keinen Heart Rate Service.")
        await client.start_notify(uuids.HEART_RATE_MEASUREMENT, self._notified)

    def _notified(self, _: Any, data: bytearray) -> None:
        try:
            self.heart_rate.set(parsers.parse_heart_rate(bytes(data)).bpm)
        except parsers.MalformedPacket:
            log.warning("ignored malformed heart rate packet")

    async def disconnect(self) -> None:
        await self._link.close()


class FtmsTrainer(TrainerAdapter):
    RESPONSE_TIMEOUT = 4.0

    def __init__(self) -> None:
        super().__init__()
        self._link = BleConnection(self)
        self._lock = asyncio.Lock()
        self._pending: tuple[int, asyncio.Future[int]] | None = None

    async def connect(self, device: DiscoveredDevice) -> None:
        self.status = TrainerStatus()
        await self._link.open(device, self._setup)

    async def _setup(self, client: BleakClient) -> None:
        _require(
            client,
            uuids.FTMS_CONTROL_POINT,
            "Der Trainer bietet kein FTMS (Fitness Machine Service). Firmware in der Wahoo-App "
            "aktualisieren. Das Wahoo-eigene Protokoll wird noch nicht unterstützt (siehe docs/hardware-poc.md).",
        )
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
        self.status.capabilities = TrainerCapabilities(simulation, target_power, resistance, power_range, resistance_range)
        await client.start_notify(uuids.FTMS_CONTROL_POINT, self._response)
        if client.services.get_characteristic(uuids.INDOOR_BIKE_DATA):
            await client.start_notify(uuids.INDOOR_BIKE_DATA, self._bike_data)
        await self._write(client, bytes([parsers.OP_REQUEST_CONTROL]))
        await self._write(client, bytes([parsers.OP_START]))
        self.status.has_control = True

    def _response(self, _: Any, data: bytearray) -> None:
        try:
            opcode, result = parsers.parse_control_response(bytes(data))
        except parsers.MalformedPacket:
            log.warning("ignored malformed control response")
            return
        if self._pending and self._pending[0] == opcode and not self._pending[1].done():
            self._pending[1].set_result(result)

    def _bike_data(self, _: Any, data: bytearray) -> None:
        try:
            power = parsers.parse_indoor_bike_power(bytes(data))
        except parsers.MalformedPacket:
            return
        if power is not None:
            self.status.reported_power = power

    async def _write(self, client: BleakClient, command: bytes) -> None:
        async with self._lock:
            future: asyncio.Future[int] = asyncio.get_running_loop().create_future()
            self._pending = (command[0], future)
            try:
                await client.write_gatt_char(uuids.FTMS_CONTROL_POINT, command, response=True)
                result = await asyncio.wait_for(future, self.RESPONSE_TIMEOUT)
            except BLE_ERRORS as exc:
                self.status.last_error = str(exc) or type(exc).__name__
                raise DeviceError(f"Trainerbefehl fehlgeschlagen: {self.status.last_error}") from exc
            finally:
                self._pending = None
        if result != 0x01:
            reason = parsers.CONTROL_RESULTS.get(result, f"code {result}")
            self.status.last_error = reason
            raise DeviceError(f"Trainer hat den Befehl abgelehnt: {reason}")
        self.status.last_error = None

    async def _command(self, supported: bool, command: bytes) -> None:
        if not supported:
            raise UnsupportedFeature("Der Trainer meldet diese Steuerungsfunktion nicht als unterstützt.")
        client = self._link.client
        if client is None or self.state != ConnectionState.CONNECTED:
            raise DeviceError("Trainer ist nicht verbunden.")
        await self._write(client, command)

    async def set_simulation_grade(self, grade: float, crr: float = 0.004, cw: float = 0.51) -> None:
        await self._command(self.status.capabilities.simulation, parsers.command_simulation(grade, crr, cw))

    async def set_target_power(self, watts: int) -> None:
        bounds = self.status.capabilities.power_range
        if bounds:
            watts = min(max(watts, bounds[0]), bounds[1])
        await self._command(self.status.capabilities.target_power, parsers.command_target_power(watts))

    async def set_resistance(self, level: float) -> None:
        bounds = self.status.capabilities.resistance_range
        if bounds:
            level = bounds[0] + (bounds[1] - bounds[0]) * min(max(level, 0.0), 100.0) / 100
        await self._command(self.status.capabilities.resistance, parsers.command_resistance(level))

    async def disconnect(self) -> None:
        client = self._link.client
        if client is not None and self.state == ConnectionState.CONNECTED:
            with contextlib.suppress(DeviceError):
                await self.make_safe()
                await self._write(client, bytes([parsers.OP_STOP, 0x01]))
        self.status.has_control = False
        await self._link.close()
