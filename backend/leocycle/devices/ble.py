from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from bleak import BleakClient, BleakScanner
from bleak.exc import BleakBluetoothNotAvailableError, BleakBluetoothNotAvailableReason, BleakError

from ..i18n import tr
from ..models import (
    ConnectionState,
    DeviceError,
    DeviceKind,
    DiscoveredDevice,
    TrainerStatus,
    UnsupportedFeature,
)
from . import parsers, uuids, wahoo
from .base import Adapter, HeartRateAdapter, PowerMeterAdapter, TrainerAdapter
from .trainer_protocols import FtmsProtocol, TrainerProtocol, WahooProtocol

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
        if isinstance(exc, BleakBluetoothNotAvailableError):
            if exc.reason == BleakBluetoothNotAvailableReason.NO_BLUETOOTH:
                raise DeviceError(tr("No Bluetooth adapter found. Connect or enable an adapter and try again.")) from exc
            if exc.reason == BleakBluetoothNotAvailableReason.POWERED_OFF:
                raise DeviceError(tr("Bluetooth is switched off. Turn it on and try again.")) from exc
        raise DeviceError(
            tr("Bluetooth scan failed. Is Bluetooth switched on and its service running? ({kind}: {error})", kind=type(exc).__name__, error=exc)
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
                raise DeviceError(tr("{device} was not found. Wake the device and try again.", device=device.name))
            self.client = BleakClient(found, disconnected_callback=self._lost)
            await self.client.connect()
            await setup(self.client)
        except DeviceError:
            await self.close()
            raise
        except Exception as exc:
            await self.close()
            raise DeviceError(tr("Connecting to {device} failed: {error}", device=device.name, error=exc)) from exc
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
        _require(client, uuids.POWER_MEASUREMENT, tr("This device has no Cycling Power Service."))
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
        _require(client, uuids.HEART_RATE_MEASUREMENT, tr("This device has no Heart Rate Service."))
        await client.start_notify(uuids.HEART_RATE_MEASUREMENT, self._notified)

    def _notified(self, _: Any, data: bytearray) -> None:
        try:
            self.heart_rate.set(parsers.parse_heart_rate(bytes(data)).bpm)
        except parsers.MalformedPacket:
            log.warning("ignored malformed heart rate packet")

    async def disconnect(self) -> None:
        await self._link.close()


class BleTrainer(TrainerAdapter):
    RESPONSE_TIMEOUT = 4.0

    def __init__(self) -> None:
        super().__init__()
        self._link = BleConnection(self)
        self._lock = asyncio.Lock()
        self._pending: tuple[int, asyncio.Future[str | None]] | None = None
        self.protocol: TrainerProtocol | None = None

    async def connect(self, device: DiscoveredDevice) -> None:
        self.status = TrainerStatus()
        self.protocol = None
        await self._link.open(device, self._setup)
        with contextlib.suppress(DeviceError):
            await self.make_safe()

    async def _setup(self, client: BleakClient) -> None:
        if client.services.get_characteristic(uuids.FTMS_CONTROL_POINT):
            self.protocol = FtmsProtocol()
        elif client.services.get_characteristic(uuids.WAHOO_CONTROL):
            self.protocol = WahooProtocol()
        else:
            raise UnsupportedFeature(
                tr("This trainer offers neither FTMS nor Wahoo control (see docs/hardware-poc.md).")
            )
        self.status.capabilities = await self.protocol.read_capabilities(client)
        await client.start_notify(self.protocol.control, self._response)
        if client.services.get_characteristic(uuids.INDOOR_BIKE_DATA):
            await client.start_notify(uuids.INDOOR_BIKE_DATA, self._bike_data)
        elif client.services.get_characteristic(uuids.POWER_MEASUREMENT):
            await client.start_notify(uuids.POWER_MEASUREMENT, self._trainer_power)
        if isinstance(self.protocol, WahooProtocol):
            await self._unlock(client)
        for command in self.protocol.start():
            await self._write(client, command)
        self.status.has_control = True

    async def _unlock(self, client: BleakClient) -> None:
        try:
            await self._write(client, wahoo.unlock())
        except DeviceError as exc:
            log.info("trainer did not acknowledge unlock: %s", exc.message)
        self.status.last_error = None

    def _response(self, _: Any, data: bytearray) -> None:
        if self.protocol is None:
            return
        try:
            opcode, error = self.protocol.parse_response(bytes(data))
        except parsers.MalformedPacket:
            log.warning("ignored malformed control response")
            return
        if self._pending and self._pending[0] == opcode and not self._pending[1].done():
            self._pending[1].set_result(error)

    def _bike_data(self, _: Any, data: bytearray) -> None:
        try:
            power = parsers.parse_indoor_bike_power(bytes(data))
        except parsers.MalformedPacket:
            return
        if power is not None:
            self.status.reported_power = power

    def _trainer_power(self, _: Any, data: bytearray) -> None:
        try:
            self.status.reported_power = max(parsers.parse_power(bytes(data)).power, 0)
        except parsers.MalformedPacket:
            return

    async def _write(self, client: BleakClient, command: bytes) -> None:
        assert self.protocol is not None
        async with self._lock:
            future: asyncio.Future[str | None] = asyncio.get_running_loop().create_future()
            self._pending = (command[0], future)
            try:
                await client.write_gatt_char(self.protocol.control, command, response=True)
                error = await asyncio.wait_for(future, self.RESPONSE_TIMEOUT)
            except BLE_ERRORS as exc:
                self.status.last_error = str(exc) or type(exc).__name__
                raise DeviceError(tr("Trainer command failed: {error}", error=self.status.last_error)) from exc
            finally:
                self._pending = None
        self.status.last_error = error
        if error:
            raise DeviceError(tr("The trainer rejected the command: {error}", error=error))

    async def _command(self, supported: bool, build: Callable[[TrainerProtocol], list[bytes]]) -> None:
        if not supported:
            raise UnsupportedFeature(tr("The trainer does not report this control feature as supported."))
        client = self._link.client
        if client is None or self.protocol is None or self.state != ConnectionState.CONNECTED:
            raise DeviceError(tr("The trainer is not connected."))
        try:
            for command in build(self.protocol):
                await self._write(client, command)
        except DeviceError:
            self.protocol.forget()
            raise

    async def set_simulation_grade(
        self, grade: float, crr: float = 0.004, cw: float = 0.51, mass_kg: float | None = None
    ) -> None:
        await self._command(
            self.status.capabilities.simulation, lambda protocol: protocol.simulation(grade, crr, cw, mass_kg)
        )

    async def set_target_power(self, watts: int) -> None:
        await self._command(self.status.capabilities.target_power, lambda protocol: protocol.target_power(watts))

    async def set_resistance(self, level: float) -> None:
        await self._command(self.status.capabilities.resistance, lambda protocol: protocol.resistance(level))

    async def disconnect(self) -> None:
        client = self._link.client
        if client is not None and self.protocol is not None and self.state == ConnectionState.CONNECTED:
            with contextlib.suppress(DeviceError):
                await self.make_safe()
                for command in self.protocol.stop():
                    await self._write(client, command)
        self.status.has_control = False
        await self._link.close()
