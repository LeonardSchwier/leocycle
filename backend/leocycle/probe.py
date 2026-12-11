from __future__ import annotations

import asyncio
import time
from collections.abc import Callable

from bleak import BleakClient

from . import wahoo_check
from .devices import ble, parsers, uuids
from .devices.base import Adapter
from .models import ConnectionState, DeviceKind, LeocycleError


async def _dump_services(address: str) -> None:
    async with BleakClient(address) as client:
        for service in client.services:
            print(f"    service {service.uuid}")
            for characteristic in service.characteristics:
                print(f"      char {characteristic.uuid} [{', '.join(characteristic.properties)}]")
        if client.services.get_characteristic(uuids.WAHOO_CONTROL_UNVERIFIED):
            print("    note: Wahoo proprietary control characteristic present (leocycle does not drive it)")
        if client.services.get_characteristic(uuids.FTMS_FEATURE):
            data = bytes(await client.read_gatt_char(uuids.FTMS_FEATURE))
            simulation, power, resistance = parsers.parse_target_features(data)
            print(f"    FTMS targets: simulation={simulation} target_power={power} resistance={resistance}")
        else:
            print("    no FTMS feature characteristic")


def _meter_values(meter: Adapter | None) -> str:
    if not isinstance(meter, ble.BlePowerMeter):
        return "no power meter"
    return f"power={meter.get_power().value} cadence={meter.get_cadence().value}"


async def _check_wahoo(address: str, seconds: float, meter: Adapter | None) -> None:
    try:
        async with BleakClient(address) as client:
            if not client.services.get_characteristic(uuids.WAHOO_CONTROL_UNVERIFIED):
                print("trainer: no Wahoo control characteristic either")
                return
            print("testing Wahoo trainer control (unverified): keep pedalling and note what you feel")
            await wahoo_check.check(client, seconds, lambda: _meter_values(meter))
    except ble.BLE_ERRORS as exc:
        print(f"Wahoo control test failed: {exc}")


async def run(seconds: float, control: bool) -> int:
    print("scanning...")
    devices = await ble.scan(8.0)
    if not devices:
        print("no cycling sensors found")
        return 1
    for device in devices:
        print(f"- {device.name} [{device.id}] rssi={device.rssi} kinds={[k.value for k in device.kinds]}")
        try:
            await _dump_services(device.id)
        except ble.BLE_ERRORS as exc:
            print(f"    could not read services: {exc}")

    factories: dict[DeviceKind, Callable[[], Adapter]] = {DeviceKind.TRAINER: ble.FtmsTrainer, DeviceKind.POWER_METER: ble.BlePowerMeter, DeviceKind.HEART_RATE: ble.BleHeartRate}
    adapters: dict[DeviceKind, Adapter] = {}
    for kind, factory in factories.items():
        candidates = [d for d in devices if kind in d.kinds]
        if not candidates:
            print(f"{kind.value}: not found")
            continue
        adapter = factory()
        try:
            await adapter.connect(candidates[0])
            adapters[kind] = adapter
            print(f"{kind.value}: connected to {candidates[0].name}")
        except LeocycleError as exc:
            print(f"{kind.value}: {exc.message}")

    trainer = adapters.get(DeviceKind.TRAINER)
    meter = adapters.get(DeviceKind.POWER_METER)
    heart = adapters.get(DeviceKind.HEART_RATE)
    wahoo_trainer = next((d for d in devices if DeviceKind.TRAINER in d.kinds), None)
    commanded: float | None = None
    try:
        if control and trainer is None and wahoo_trainer:
            await _check_wahoo(wahoo_trainer.id, seconds, meter)
            return 0 if meter else 2
        started = time.monotonic()
        while (elapsed := time.monotonic() - started) < seconds:
            await asyncio.sleep(1)
            if control and isinstance(trainer, ble.FtmsTrainer) and trainer.state == ConnectionState.CONNECTED:
                grade = (0.0, 3.0, 6.0, 0.0)[int(elapsed / seconds * 4) % 4]
                if grade != commanded:
                    try:
                        await trainer.set_simulation_grade(grade)
                        commanded = grade
                        print(f">> grade {grade}% accepted")
                    except LeocycleError as exc:
                        print(f">> grade {grade}% failed: {exc.message}")
                        commanded = grade
            line = [f"t={elapsed:5.0f}s"]
            if isinstance(meter, ble.BlePowerMeter):
                line.append(f"power={meter.get_power().value} cadence={meter.get_cadence().value}")
            if isinstance(heart, ble.BleHeartRate):
                line.append(f"hr={heart.get_heart_rate().value}")
            if isinstance(trainer, ble.FtmsTrainer):
                line.append(f"trainer_power={trainer.status.reported_power}")
            print(" ".join(line))
    finally:
        for adapter in adapters.values():
            await adapter.disconnect()
    return 0 if len(adapters) == 3 else 2
