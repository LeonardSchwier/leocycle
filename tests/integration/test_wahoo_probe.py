import asyncio
from types import SimpleNamespace

from leocycle import wahoo_check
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


class FakeClient:
    def __init__(self):
        self.written = []

    async def start_notify(self, _, callback):
        self.callback = callback

    async def write_gatt_char(self, _, command, response):
        self.written.append(command)
        self.callback(None, bytes([0x01, command[0], 0x01, 0x00]))


def test_the_wahoo_check_leaves_the_trainer_flat_even_when_interrupted(capsys):
    client = FakeClient()

    async def interrupted(_):
        raise KeyboardInterrupt

    try:
        asyncio.run(wahoo_check.check(client, 60, lambda: "", pause=interrupted))
    except KeyboardInterrupt:
        pass
    assert client.written[-1] == wahoo.grade(0)
    assert "accepted" in capsys.readouterr().out
