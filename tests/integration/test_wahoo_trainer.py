import asyncio
from types import SimpleNamespace

import pytest
from leocycle.devices import ble, uuids, wahoo
from leocycle.models import DeviceError, DeviceKind, DiscoveredDevice

SNAP = DiscoveredDevice("snap", "KICKR SNAP", (DeviceKind.TRAINER,))


class SnapWithoutFtms:
    def __init__(self, *_, **__):
        self.written = []
        self.reject = set()
        self.callbacks = {}
        present = {uuids.WAHOO_CONTROL, uuids.POWER_MEASUREMENT}
        self.services = SimpleNamespace(get_characteristic=lambda uuid: uuid if uuid in present else None)

    async def connect(self):
        return None

    async def disconnect(self):
        return None

    async def start_notify(self, uuid, callback):
        self.callbacks[uuid] = callback

    async def write_gatt_char(self, uuid, command, response):
        assert uuid == uuids.WAHOO_CONTROL
        self.written.append(command)
        result = 0x02 if command[0] in self.reject or command[0] == wahoo.OP_UNLOCK else 0x01
        self.callbacks[uuid](None, bytearray([0x01, command[0], result]))


@pytest.fixture
def snap(monkeypatch):
    client = SnapWithoutFtms()

    async def find(*_, **__):
        return SNAP

    monkeypatch.setattr(ble.BleakScanner, "find_device_by_address", find)
    monkeypatch.setattr(ble, "BleakClient", lambda *_, **__: client)
    return client


def test_a_trainer_without_ftms_follows_the_road_and_workout_targets_and_is_left_flat(snap):
    async def ride():
        trainer = ble.BleTrainer()
        await trainer.connect(SNAP)
        capabilities = trainer.status.capabilities
        assert (capabilities.simulation, capabilities.target_power, capabilities.resistance) == (True, True, False)
        await trainer.set_simulation_grade(3.0, 0.004, 0.51, 83.0)
        await trainer.set_simulation_grade(4.0, 0.004, 0.51, 83.0)
        await trainer.set_target_power(180)
        await trainer.set_simulation_grade(2.0, 0.004, 0.51, 83.0)
        await trainer.disconnect()

    asyncio.run(ride())
    mode = wahoo.sim_mode(83.0)
    assert snap.written == [
        wahoo.unlock(), mode, wahoo.grade(0), wahoo.grade(3), wahoo.grade(4), wahoo.target_power(180),
        mode, wahoo.grade(2), wahoo.grade(0),
    ]


def test_a_rejected_command_is_reported_and_simulation_mode_is_sent_again(snap):
    async def ride():
        trainer = ble.BleTrainer()
        await trainer.connect(SNAP)
        snap.reject = {wahoo.OP_GRADE}
        with pytest.raises(DeviceError, match="rejected"):
            await trainer.set_simulation_grade(5.0)
        snap.reject = set()
        snap.written.clear()
        await trainer.set_simulation_grade(5.0)

    asyncio.run(ride())
    assert snap.written == [wahoo.sim_mode(83.0), wahoo.grade(5)]
