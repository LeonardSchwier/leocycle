import asyncio

import pytest
from bleak.exc import BleakBluetoothNotAvailableError, BleakBluetoothNotAvailableReason
from leocycle.database.db import Database
from leocycle.devices import ble
from leocycle.devices.manager import DeviceManager
from leocycle.models import DeviceError, DeviceKind, DiscoveredDevice


class BusUnavailable(Exception):
    pass


def unavailable(*args, **kwargs):
    raise BusUnavailable("org.bluez is not running")


def test_a_missing_bluetooth_stack_is_reported_as_a_readable_error(monkeypatch):
    monkeypatch.setattr(ble.BleakScanner, "discover", unavailable)
    with pytest.raises(DeviceError, match="Bluetooth scan failed"):
        asyncio.run(ble.scan(1))


def test_a_failed_connection_leaves_the_device_disconnected(monkeypatch):
    monkeypatch.setattr(ble.BleakScanner, "find_device_by_address", unavailable)
    manager = DeviceManager(Database(":memory:"))
    manager.known["aa"] = DiscoveredDevice("aa", "SRAM", (DeviceKind.POWER_METER,))
    with pytest.raises(DeviceError, match="SRAM"):
        asyncio.run(manager.connect("aa", DeviceKind.POWER_METER))
    assert manager.status()["power_meter"]["state"] == "disconnected"
    assert manager.database.devices() == []


@pytest.mark.parametrize(
    ("reason", "expected"),
    [
        (BleakBluetoothNotAvailableReason.NO_BLUETOOTH, "No Bluetooth adapter"),
        (BleakBluetoothNotAvailableReason.POWERED_OFF, "Bluetooth is switched off"),
    ],
)
def test_scan_explains_adapter_state(monkeypatch, reason, expected):
    error = BleakBluetoothNotAvailableError("unavailable", reason)

    async def discover(**kwargs):
        raise error

    monkeypatch.setattr(ble.BleakScanner, "discover", discover)
    with pytest.raises(DeviceError, match=expected) as caught:
        asyncio.run(ble.scan(1))
    assert caught.value.__cause__ is error
