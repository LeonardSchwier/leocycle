import asyncio

from leocycle.models import ConnectionState, Quality


def test_samples_are_kept_at_the_sensors_own_rate_only_while_riding(harness):
    harness.service.start("talrunde")
    harness.advance(5)
    activity_id = harness.service.ride.activity["id"]
    kinds = [s["kind"] for s in harness.database.samples(activity_id)]
    assert kinds.count("power") > 20 and kinds.count("heart_rate") > 20
    harness.service.pause()
    harness.advance(5)
    assert len(harness.database.samples(activity_id)) == len(kinds)
    harness.service.discard()
    assert harness.database.samples(activity_id) == []


def test_implausible_sensor_values_are_marked_invalid_and_not_used(harness):
    harness.heart.heart_rate.set(0)
    assert harness.heart.get_heart_rate().quality == Quality.INVALID
    harness.meter.power.set(9000)
    assert (harness.meter.get_power().value, harness.meter.get_power().quality) == (None, Quality.INVALID)


def test_a_trainer_that_reconnects_during_a_ride_gets_the_gradient_again(harness):
    harness.service.start("panoramapass", start_m=4000)
    harness.advance(2)
    asyncio.run(harness.service.control_trainer())
    harness.trainer.commands.clear()
    harness.trainer._set_state(ConnectionState.LOST)
    harness.trainer._set_state(ConnectionState.CONNECTED)
    harness.service.resume()
    harness.advance(2)
    asyncio.run(harness.service.control_trainer())
    assert [name for name, _ in harness.trainer.commands] == ["grade"]
