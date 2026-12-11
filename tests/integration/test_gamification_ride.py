import pytest
from conftest import PROFILE
from fastapi.testclient import TestClient
from leocycle.api.app import create_app
from leocycle.config import Config
from leocycle.gamification.rules import CLIMBS, resolve

BASE = "http://127.0.0.1:3000"
PROFILE_BODY = {**PROFILE, "preferred_camera": "third"}


def real_sensors(harness):
    for adapter in harness.devices.adapters.values():
        adapter.simulated = False


def switch_on(harness):
    harness.database.save_profile({**PROFILE, "gamification": True})


def notices(harness):
    return [m["message"] for m in harness.of_type("notice")]


def test_nothing_is_reported_while_gamification_is_off(harness):
    real_sensors(harness)
    harness.service.start("genova", resolve(CLIMBS[2])[0])
    harness.advance(400, step=0.5)
    activity = harness.service.finish()
    assert notices(harness) == []
    assert "progress" not in activity
    assert harness.database.progress_rides() == []


def test_a_climb_best_is_announced_during_the_ride_and_not_again_at_the_end(harness):
    switch_on(harness)
    real_sensors(harness)
    harness.service.start("genova", resolve(CLIMBS[2])[0])
    harness.advance(400, step=0.5)
    live = notices(harness)
    assert any(m.startswith("New personal best on Génova ramp: ") for m in live)
    assert "Level 1 reached." not in live
    assert "Achievement earned: First ride" in live
    activity = harness.service.finish()
    assert activity["workout_completed"] is False
    assert "progress" not in activity
    summary = harness.service.progress.summary()
    assert summary["rides"] == 1
    assert summary["climbs"][2]["best_seconds"] is not None


def test_what_was_not_announced_during_the_ride_is_reported_when_it_ends(harness):
    real_sensors(harness)
    harness.service.start("talrunde")
    harness.advance(120, step=0.5)
    switch_on(harness)
    activity = harness.service.finish()
    assert activity["progress"]["messages"] == ["Achievement earned: First ride"]


def test_a_ride_with_simulated_sensors_earns_and_announces_nothing(harness):
    switch_on(harness)
    harness.service.start("genova", resolve(CLIMBS[2])[0])
    harness.advance(400, step=0.5)
    activity = harness.service.finish()
    assert activity["simulated"] is True
    assert notices(harness) == []
    assert "progress" not in activity
    assert harness.service.progress.summary()["rides"] == 0


@pytest.fixture
def client(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<!doctype html><title>leocycle</title>")
    app = create_app(Config(data_dir=tmp_path / "data", web_dir=web, simulate=True))
    with TestClient(app, base_url=BASE) as started:
        started.headers["x-leocycle-token"] = started.get("/api/session").json()["token"]
        yield started


def test_the_api_shows_nothing_until_the_profile_switches_it_on(client):
    assert client.put("/api/profile", json=PROFILE_BODY).json()["profile"]["gamification"] is False
    assert "progress" not in client.get("/api/dashboard").json()
    assert "climbs" not in client.get("/api/routes/sa-calobra").json()
    assert client.put("/api/profile", json={**PROFILE_BODY, "gamification": True}).json()["profile"]["gamification"] is True
    progress = client.get("/api/dashboard").json()["progress"]
    assert progress["level"] == 1 and progress["xp"] == 0
    assert len(progress["achievements"]) == 8
    climbs = client.get("/api/routes/sa-calobra").json()["climbs"]
    assert [c["name"] for c in climbs] == ["Sa Calobra main climb"]
    assert climbs[0]["best_seconds"] is None
    client.put("/api/profile", json=PROFILE_BODY)
    assert "progress" not in client.get("/api/dashboard").json()


def test_deleting_a_ridden_activity_removes_its_achievement_and_points(harness):
    switch_on(harness)
    real_sensors(harness)
    harness.service.start("talrunde")
    harness.advance(120, step=0.5)
    activity = harness.service.finish()
    summary = harness.service.progress.summary()
    assert summary["xp"] > 0
    assert next(a for a in summary["achievements"] if a["id"] == "first_ride")["earned_at"] is not None
    harness.service.delete_activity(activity["id"])
    summary = harness.service.progress.summary()
    assert summary["xp"] == 0
    assert next(a for a in summary["achievements"] if a["id"] == "first_ride")["earned_at"] is None
