import pytest
from conftest import PROFILE
from leocycle.workouts.library import builtin_workouts

WITHOUT_FTP = {**PROFILE, "ftp_watts": None}


def test_riding_without_a_known_ftp_records_no_ftp_and_shows_no_power_zone(harness):
    harness.database.save_profile(WITHOUT_FTP)
    harness.service.start("talrunde")
    harness.advance(5)
    telemetry = harness.service.telemetry()
    assert telemetry["power_zone"] is None
    assert harness.service.finish()["ftp_at_activity"] is None


def test_workouts_without_a_known_ftp_assume_two_watts_per_kilogram(harness):
    harness.database.save_profile(WITHOUT_FTP)
    harness.service.start("talrunde", workout=builtin_workouts()[1], erg=True)
    harness.advance(1)
    assert harness.service.telemetry()["workout"]["target_watts"] == pytest.approx(150 * 0.45, abs=1)
