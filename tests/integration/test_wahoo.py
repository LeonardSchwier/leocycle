import asyncio
from types import SimpleNamespace

from leocycle.devices import ble, uuids, wahoo
from leocycle.models import DeviceKind


def test_a_trainer_is_never_offered_as_the_power_meter(monkeypatch):
    def advertisement(name):
        return SimpleNamespace(local_name=name, service_uuids=[uuids.CYCLING_POWER_SERVICE], rssi=-60)

    async def discover(**_):
        return {
            "a": (SimpleNamespace(address="a", name=None), advertisement("KICKR SNAP 0000")),
            "b": (SimpleNamespace(address="b", name=None), advertisement("Quarq")),
        }

    monkeypatch.setattr(ble.BleakScanner, "discover", discover)
    kinds = {d.name: d.kinds for d in asyncio.run(ble.scan(0))}
    assert kinds == {"KICKR SNAP 0000": (DeviceKind.TRAINER,), "Quarq": (DeviceKind.POWER_METER,)}


def test_wahoo_commands_are_encoded_like_the_documented_implementations():
    assert wahoo.unlock() == bytes.fromhex("20eefc")
    assert wahoo.sim_mode(83.0) == bytes.fromhex("436c202800fe01")
    assert wahoo.grade(0) == bytes.fromhex("460080")
    assert wahoo.target_power(180) == bytes.fromhex("42b400")
