import struct

import pytest
from leocycle.devices import parsers


def test_power_measurement_with_all_optional_fields():
    data = struct.pack("<HhBHIHHH", 0x35, 245, 100, 7, 1000, 2000, 321, 4096)
    measurement = parsers.parse_power(data)
    assert (measurement.power, measurement.crank_revolutions, measurement.crank_event_time) == (245, 321, 4096)


def test_truncated_power_packet_is_rejected():
    with pytest.raises(parsers.MalformedPacket):
        parsers.parse_power(struct.pack("<Hh", 0x20, 200))


def test_cadence_comes_from_crank_revolutions_and_survives_counter_wrap():
    tracker = parsers.CadenceTracker()
    assert tracker.update(parsers.PowerMeasurement(200, 65535, 65000), 0.0) is None
    assert tracker.update(parsers.PowerMeasurement(200, 1, (65000 + 1365) % 65536), 1.3) == pytest.approx(90, abs=0.1)
    assert tracker.update(parsers.PowerMeasurement(0, 1, (65000 + 1365) % 65536), 6.0) == 0


def test_power_meter_without_crank_data_reports_no_cadence():
    assert parsers.CadenceTracker().update(parsers.PowerMeasurement(200), 0.0) is None


@pytest.mark.parametrize(
    "data,expected",
    [(bytes([0x00, 142]), 142), (struct.pack("<BH", 0x01, 201), 201), (bytes([0x04, 80]), None), (bytes([0x06, 80]), 80), (bytes([0, 0]), None)],
)
def test_heart_rate(data, expected):
    assert parsers.parse_heart_rate(data).bpm == expected


def test_ftms_commands_use_little_endian_scaled_fields():
    assert parsers.command_simulation(5.25, 0.004, 0.51) == bytes([0x11, 0, 0, 0x0D, 0x02, 40, 51])
    assert parsers.command_simulation(-3.0)[3:5] == struct.pack("<h", -300)
    assert parsers.command_target_power(250) == bytes([0x05, 0xFA, 0x00])
    assert parsers.command_resistance(40.0) == bytes([0x04, 255])
    assert parsers.parse_control_response(bytes([0x80, 0x05, 0x01])) == (5, 1)


def test_ftms_features_and_ranges():
    features = struct.pack("<II", 0, (1 << 13) | (1 << 3))
    assert parsers.parse_target_features(features) == (True, True, False)
    assert parsers.parse_power_range(struct.pack("<hhH", 0, 800, 1)) == (0, 800)
    assert parsers.parse_resistance_range(struct.pack("<hhH", 0, 1000, 10)) == (0.0, 100.0)


def test_trainer_reported_power():
    assert parsers.parse_indoor_bike_power(struct.pack("<HHHh", 0x44, 3000, 180, 231)) == 231
    assert parsers.parse_indoor_bike_power(struct.pack("<HH", 0x00, 3000)) is None
