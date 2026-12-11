import pytest
from conftest import PROFILE
from fastapi.testclient import TestClient
from leocycle.api.app import Services, create_app
from leocycle.config import Config
from leocycle.workouts.library import builtin_workouts

BASE = "http://127.0.0.1:3000"
BODY = {**PROFILE, "preferred_camera": "third"}
RAMP = next(w for w in builtin_workouts() if w["id"] == "builtin-ramp")


def seed(database, activity_id="ride1", simulated=False, minutes=14):
    database.create_activity(
        {
            "id": activity_id, "name": "Ramp Test", "status": "completed", "started_at": 1.0, "simulated": simulated,
            "workout_id": "builtin-ramp", "workout_steps": RAMP["steps"], "duration_seconds": 1000.0,
        }
    )
    quality = "estimated" if simulated else "ok"
    for second in range(300):
        database.add_record(activity_id, {"timestamp": second, "step_index": 0, "power": 150, "data_quality": {"power": quality}})
    for step in range(minutes):
        for second in range(60):
            database.add_record(
                activity_id,
                {"timestamp": 300 + step * 60 + second, "step_index": 1 + step, "power": round(300 * (0.5 + 0.05 * step)), "trainer_power": 800, "data_quality": {"power": quality}},
            )


@pytest.fixture
def stack(tmp_path):
    config = Config(data_dir=tmp_path / "data", web_dir=tmp_path / "web", simulate=True)
    services = Services(config)
    with TestClient(create_app(config, services, background=False), base_url=BASE) as client:
        client.headers["x-leocycle-token"] = client.get("/api/session").json()["token"]
        yield client, services.database


def test_activity_carries_the_estimate_and_accepting_updates_profile_and_history(stack):
    client, database = stack
    client.put("/api/profile", json=BODY)
    seed(database)
    estimate = client.get("/api/activities/ride1").json()["activity"]["ftp_estimate"]
    assert estimate == {"test": "ramp", "watts": 259, "basis_watts": 345, "reason": None}
    accepted = client.post("/api/activities/ride1/ftp-estimate/accept").json()
    assert accepted["profile"]["ftp_watts"] == 259 and accepted["previous_ftp_watts"] == 250
    assert client.get("/api/profile").json()["profile"]["ftp_watts"] == 259
    newest = accepted["ftp_history"][0]
    assert (newest["ftp_watts"], newest["previous_watts"], newest["source"], newest["activity_id"]) == (259, 250, "activity", "ride1")
    client.post("/api/activities/ride1/ftp-estimate/accept")
    assert len(client.get("/api/profile").json()["ftp_history"]) == 2


def test_manual_changes_are_recorded_and_unchanged_saves_are_not(stack):
    client, _ = stack
    client.put("/api/profile", json=BODY)
    client.put("/api/profile", json=BODY)
    client.put("/api/profile", json={**BODY, "ftp_watts": 270})
    history = client.get("/api/profile").json()["ftp_history"]
    assert [(h["ftp_watts"], h["previous_watts"], h["source"]) for h in history] == [(270, 250, "manual"), (250, None, "manual")]


def test_history_shows_only_the_last_five_changes(stack):
    client, _ = stack
    client.put("/api/profile", json=BODY)
    for watts in range(255, 285, 5):
        client.put("/api/profile", json={**BODY, "ftp_watts": watts})
    history = client.get("/api/profile").json()["ftp_history"]
    assert [h["ftp_watts"] for h in history] == [280, 275, 270, 265, 260]


def test_history_survives_deleting_the_ride_and_marks_it(stack):
    client, database = stack
    client.put("/api/profile", json=BODY)
    seed(database)
    client.post("/api/activities/ride1/ftp-estimate/accept")
    assert client.get("/api/profile").json()["ftp_history"][0]["ride_deleted"] is False
    database.delete_activity("ride1")
    entry = client.get("/api/profile").json()["ftp_history"][0]
    assert entry["ftp_watts"] == 259 and entry["ride_deleted"] and entry["activity_id"] is None


def test_simulated_rides_offer_nothing_and_cannot_be_accepted(stack):
    client, database = stack
    client.put("/api/profile", json=BODY)
    seed(database, simulated=True)
    assert client.get("/api/activities/ride1").json()["activity"]["ftp_estimate"]["reason"] == "simulated"
    assert client.post("/api/activities/ride1/ftp-estimate/accept").status_code == 409
    assert client.get("/api/profile").json()["profile"]["ftp_watts"] == 250


def test_too_short_ramps_cannot_be_accepted(stack):
    client, database = stack
    client.put("/api/profile", json=BODY)
    seed(database, minutes=5)
    assert client.post("/api/activities/ride1/ftp-estimate/accept").status_code == 409


def test_a_finished_simulated_test_ride_stores_the_reason(harness):
    harness.service.start("talrunde", workout=next(w for w in builtin_workouts() if w["id"] == "builtin-ramp"), erg=True)
    harness.advance(5)
    activity = harness.service.finish()
    assert activity["ftp_estimate"] == {"test": "ramp", "watts": None, "basis_watts": None, "reason": "simulated"}
    harness.service.start("talrunde")
    harness.advance(3)
    assert harness.service.finish()["ftp_estimate"] is None
