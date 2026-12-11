from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable

from ..database.db import Database
from ..i18n import tr
from ..models import ConnectionState, DeviceError, DeviceKind, DiscoveredDevice, NotFound
from . import ble, sim
from .base import Adapter, HeartRateAdapter, PowerMeterAdapter, TrainerAdapter

log = logging.getLogger(__name__)

BACKOFF_SECONDS = (1, 2, 4, 8, 15)


class DeviceManager:
    def __init__(self, database: Database, simulate: bool = False) -> None:
        self.database = database
        self.simulate = simulate
        self.rider = sim.SimulatedRider()
        self.adapters: dict[DeviceKind, Adapter] = {}
        self.known: dict[str, DiscoveredDevice] = {}
        self.listeners: list[Callable[[DeviceKind, ConnectionState, ConnectionState], None]] = []
        self.sample_listeners: list[Callable[[str, float], None]] = []
        self._states: dict[DeviceKind, ConnectionState] = {}
        self._reconnects: dict[DeviceKind, asyncio.Task] = {}
        self._locks = {kind: asyncio.Lock() for kind in DeviceKind}

    @property
    def trainer(self) -> TrainerAdapter | None:
        adapter = self.adapters.get(DeviceKind.TRAINER)
        return adapter if isinstance(adapter, TrainerAdapter) else None

    @property
    def power_meter(self) -> PowerMeterAdapter | None:
        adapter = self.adapters.get(DeviceKind.POWER_METER)
        return adapter if isinstance(adapter, PowerMeterAdapter) else None

    @property
    def heart_rate(self) -> HeartRateAdapter | None:
        adapter = self.adapters.get(DeviceKind.HEART_RATE)
        return adapter if isinstance(adapter, HeartRateAdapter) else None

    def _create(self, kind: DeviceKind, device: DiscoveredDevice) -> Adapter:
        if device.simulated:
            simulated: dict[DeviceKind, Callable[[sim.SimulatedRider], Adapter]] = {
                DeviceKind.TRAINER: sim.SimTrainer,
                DeviceKind.POWER_METER: sim.SimPowerMeter,
                DeviceKind.HEART_RATE: sim.SimHeartRate,
            }
            return simulated[kind](self.rider)
        real: dict[DeviceKind, Callable[[], Adapter]] = {
            DeviceKind.TRAINER: ble.BleTrainer,
            DeviceKind.POWER_METER: ble.BlePowerMeter,
            DeviceKind.HEART_RATE: ble.BleHeartRate,
        }
        return real[kind]()

    async def scan(self, seconds: float = 6.0) -> list[DiscoveredDevice]:
        found = list(sim.SIMULATED_DEVICES) if self.simulate else await ble.scan(seconds)
        self.known.update({d.id: d for d in found})
        return found

    def _lookup(self, device_id: str, kind: DeviceKind) -> DiscoveredDevice:
        if device_id.startswith("sim:"):
            if not self.simulate:
                raise DeviceError(tr("Simulated devices are only available with `--simulate`."))
            for device in sim.SIMULATED_DEVICES:
                if device.id == device_id and kind in device.kinds:
                    return device
            raise NotFound(tr("Unknown simulated device."))
        if device_id in self.known:
            return self.known[device_id]
        for row in self.database.devices():
            if row["bluetooth_identifier"] == device_id:
                return DiscoveredDevice(device_id, row["name"], (kind,), tuple(row["service_uuids"]))
        raise NotFound(tr("Unknown device. Please scan first."))

    async def connect(self, device_id: str, kind: DeviceKind) -> None:
        self._cancel_reconnect(kind)
        device = self._lookup(device_id, kind)
        async with self._locks[kind]:
            await self._drop(kind)
            adapter = self._create(kind, device)
            adapter.on_state = self._changed
            self.adapters[kind] = adapter
            await adapter.connect(device)
        if not device.simulated:
            self.database.save_device(device.id, device.name, kind.value, list(device.service_uuids))

    async def disconnect(self, kind: DeviceKind, forget_auto_connect: bool = True) -> None:
        self._cancel_reconnect(kind)
        adapter = self.adapters.get(kind)
        if forget_auto_connect and adapter and adapter.device:
            self.database.set_auto_connect(adapter.device.id, kind.value, False)
        async with self._locks[kind]:
            await self._drop(kind)

    async def _drop(self, kind: DeviceKind) -> None:
        adapter = self.adapters.get(kind)
        if adapter:
            await adapter.disconnect()
            self.adapters.pop(kind, None)

    def _changed(self, adapter: Adapter) -> None:
        kind = adapter.kind
        if self.adapters.get(kind) is not adapter:
            return
        previous = self._states.get(kind, ConnectionState.DISCONNECTED)
        self._states[kind] = adapter.state
        self._forward_samples(adapter)
        for listener in self.listeners:
            listener(kind, previous, adapter.state)
        if adapter.state == ConnectionState.LOST and not adapter.simulated and kind not in self._reconnects:
            self._reconnects[kind] = asyncio.get_running_loop().create_task(self._reconnect(kind, adapter))

    def _forward_samples(self, adapter: Adapter) -> None:
        def forward(name: str) -> Callable[[float], None]:
            def deliver(value: float) -> None:
                if self.adapters.get(adapter.kind) is adapter:
                    for listener in self.sample_listeners:
                        listener(name, value)

            return deliver

        if isinstance(adapter, PowerMeterAdapter):
            adapter.power.listener = forward("power")
            adapter.cadence.listener = forward("cadence")
        elif isinstance(adapter, HeartRateAdapter):
            adapter.heart_rate.listener = forward("heart_rate")

    async def _reconnect(self, kind: DeviceKind, adapter: Adapter) -> None:
        device = adapter.device
        attempt = 0
        try:
            while device and self.adapters.get(kind) is adapter:
                await asyncio.sleep(BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS) - 1)])
                attempt += 1
                try:
                    async with self._locks[kind]:
                        await adapter.connect(device)
                    return
                except DeviceError as exc:
                    log.info("reconnect %s failed: %s", kind.value, exc.message)
                    adapter._set_state(ConnectionState.LOST)
        finally:
            if self._reconnects.get(kind) is asyncio.current_task():
                del self._reconnects[kind]

    def _cancel_reconnect(self, kind: DeviceKind) -> None:
        task = self._reconnects.pop(kind, None)
        if task:
            task.cancel()

    async def auto_connect(self) -> None:
        rows = [r for r in self.database.devices() if r["auto_connect"] and r["enabled"]]

        async def attempt(row: dict) -> None:
            try:
                await self.connect(row["bluetooth_identifier"], DeviceKind(row["device_type"]))
            except (DeviceError, NotFound) as exc:
                log.info("auto connect failed: %s", exc.message)

        latest = {row["device_type"]: row for row in sorted(rows, key=lambda r: r["last_connected_at"])}
        await asyncio.gather(*(attempt(row) for row in latest.values()))

    def status(self) -> dict:
        result = {}
        for kind in DeviceKind:
            adapter = self.adapters.get(kind)
            entry: dict = {
                "state": (adapter.state if adapter else ConnectionState.DISCONNECTED).value,
                "device_id": adapter.device.id if adapter and adapter.device else None,
                "name": adapter.device.name if adapter and adapter.device else None,
                "simulated": bool(adapter and adapter.simulated),
            }
            if isinstance(adapter, TrainerAdapter):
                caps = adapter.status.capabilities
                entry["capabilities"] = {
                    "simulation": caps.simulation,
                    "target_power": caps.target_power,
                    "resistance": caps.resistance,
                }
                entry["reported_power"] = adapter.status.reported_power
                entry["last_error"] = adapter.status.last_error
            result[kind.value] = entry
        return result

    async def close(self) -> None:
        for kind in list(self.adapters):
            await self.disconnect(kind, forget_auto_connect=False)
