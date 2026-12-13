import pytest
from conftest import PROFILE
from fastapi.testclient import TestClient
from leocycle.api.app import create_app
from leocycle.config import Config

BASE = "http://127.0.0.1:3000"
PROFILE_BODY = {**PROFILE, "preferred_camera": "third"}


@pytest.fixture
def client(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<!doctype html><title>leocycle</title>")
    (tmp_path / "secret.txt").write_text("secret")
    app = create_app(Config(data_dir=tmp_path / "data", web_dir=web, simulate=True))
    with TestClient(app, base_url=BASE) as started:
        started.headers["x-leocycle-token"] = started.get("/api/session").json()["token"]
        yield started


def connect_all(client):
    for device, kind in (("sim:trainer", "trainer"), ("sim:power", "power_meter"), ("sim:heart", "heart_rate")):
        assert client.post("/api/devices/connect", json={"device_id": device, "kind": kind}).status_code == 200


def test_api_refuses_requests_without_the_session_token(client):
    del client.headers["x-leocycle-token"]
    assert client.get("/api/profile").status_code == 401
    assert client.get("/api/health").status_code == 200


@pytest.mark.parametrize(
    "headers",
    [{"origin": "http://evil.example"}, {"origin": "http://127.0.0.1:9999"}, {"host": "evil.example"}, {"sec-fetch-site": "cross-site"}],
)
def test_other_websites_cannot_reach_the_api_or_get_a_token(client, headers):
    assert client.get("/api/session", headers=headers).status_code == 403


def test_static_files_cannot_escape_the_web_directory(client):
    assert "secret" not in client.get("/..%2Fsecret.txt").text
    page = client.get("/activities")
    assert "leocycle" in page.text and "default-src 'self'" in page.headers["content-security-policy"]


def test_profile_is_validated(client):
    assert client.put("/api/profile", json={**PROFILE_BODY, "ftp_watts": 5}).status_code == 422
    assert client.put("/api/profile", json=PROFILE_BODY).json()["profile"]["ftp_watts"] == 250
    assert client.put("/api/profile/camera", json={"preferred_camera": "first"}).json()["profile"]["preferred_camera"] == "first"


def test_graphics_quality_defaults_to_automatic(client):
    body = {key: value for key, value in PROFILE_BODY.items() if key != "graphics_quality"}
    assert client.put("/api/profile", json=body).json()["profile"]["graphics_quality"] == "auto"
    assert client.put("/api/profile", json={**PROFILE_BODY, "graphics_quality": "fancy"}).status_code == 422


def test_workout_crud_and_import(client):
    zwo = b'<workout_file><name>Up</name><workout><SteadyState Duration="60" Power="0.8"/></workout></workout_file>'
    imported = client.post("/api/workouts/import", files={"file": ("up.zwo", zwo)}).json()
    assert (imported["name"], imported["total_duration"], imported["source_format"]) == ("Up", 60, "zwo")
    assert client.post("/api/workouts/import", files={"file": ("bad.zwo", b"<x")}).status_code == 422
    body = {"name": "Mine", "steps": [{"step_type": "steady", "duration_seconds": 30, "target_type": "watts", "target_value": 150}]}
    made = client.post("/api/workouts", json=body).json()
    assert client.put(f"/api/workouts/{made['id']}", json={**body, "name": "Renamed"}).json()["name"] == "Renamed"
    assert client.delete(f"/api/workouts/{made['id']}").status_code == 200
    assert client.delete("/api/workouts/builtin-recovery").status_code == 404
    listed = {w["id"] for w in client.get("/api/workouts").json()["workouts"]}
    assert {"builtin-ramp", "builtin-ftp-test-20", "builtin-threshold"} <= listed


def test_complete_ride_over_http_and_websocket(client):
    client.put("/api/profile", json=PROFILE_BODY)
    connect_all(client)
    with client.websocket_connect("/api/ws", headers={"host": "127.0.0.1:3000", "origin": BASE}) as socket:
        socket.send_json({"token": client.headers["x-leocycle-token"]})
        assert socket.receive_json()["type"] == "device_status"
        assert socket.receive_json()["type"] == "activity_state"
        assert client.post("/api/ride/start", json={"route_id": "talrunde"}).json()["state"] == "running"
        telemetry = None
        while not telemetry or not telemetry.get("elapsed_time", 0) > 1.2:
            message = socket.receive_json()
            if message["type"] == "telemetry":
                telemetry = message
    assert telemetry["power"] > 0 and telemetry["timestamp"]
    activity = client.post("/api/ride/finish").json()
    download = client.get(f"/api/activities/{activity['id']}/fit")
    assert download.status_code == 200 and download.content[8:12] == b".FIT"
    detail = client.get(f"/api/activities/{activity['id']}").json()
    assert detail["records"]
    assert client.get("/api/dashboard").json()["count"] == 1
    assert client.delete(f"/api/activities/{activity['id']}").status_code == 409
    assert client.delete(f"/api/activities/{activity['id']}?confirm=true").status_code == 200
    assert client.get("/api/activities").json()["activities"] == []


def test_websocket_rejects_a_wrong_token_and_a_foreign_origin(client):
    from starlette.websockets import WebSocketDisconnect

    with client.websocket_connect("/api/ws", headers={"host": "127.0.0.1:3000"}) as socket:
        socket.send_json({"token": "wrong"})
        with pytest.raises(WebSocketDisconnect):
            socket.receive_json()
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/ws", headers={"host": "127.0.0.1:3000", "origin": "http://evil.example"}) as socket:
            socket.receive_json()


def test_routes(client):
    listing = client.get("/api/routes").json()
    assert {r["id"] for r in listing["routes"]} == {"talrunde", "waldhuegel", "panoramapass", "kuestenstrasse", "gletscherrunde", "sa-calobra", "esporles", "genova", "berlin-mitte", "erkner", "hamburg-classic", "kesselberg", "roth", "muenchen-starnberg", "transalp-1", "transalp-2", "transalp-3", "transalp-4"}
    assert {r["region"] for r in listing["routes"]} <= {r["id"] for r in listing["regions"]}
    detail = client.get("/api/routes/gen-3-8-1").json()
    assert len(detail["x"]) == len(detail["y"]) == len(detail["z"])


def test_only_map_routes_have_scenery(client):
    client.headers["x-leocycle-token"] = client.get("/api/session").json()["token"]
    scenery = client.get("/api/routes/sa-calobra/scenery").json()
    assert scenery["terrain"]["tiles"] and scenery["road"] and scenery["theme"] == "mallorca"
    assert client.get("/api/routes/talrunde/scenery").status_code == 404


def test_activities_list_carries_the_garmin_upload_state(client):
    database = client.app.state.services.database
    for number, status in enumerate(("uploaded", "failed", None), start=1):
        database.create_activity({"id": f"a{number}", "status": "completed", "started_at": float(number), "simulated": False})
        if status:
            database.queue_sync(f"a{number}")
            database.update_sync(f"a{number}", status=status)
    listed = client.get("/api/activities").json()["activities"]
    assert {a["id"]: a["sync_status"] for a in listed} == {"a1": "uploaded", "a2": "failed", "a3": None}
