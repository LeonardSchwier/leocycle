import asyncio

import pytest
from garminconnect import GarminConnectConnectionError, GarminConnectTooManyRequestsError
from leocycle.database.db import Database
from leocycle.garmin.service import GarminService
from leocycle.models import GarminError


class MemoryStore:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def get(self, name):
        return self.values.get(name)

    def set(self, name, value):
        self.values[name] = value

    def delete(self, name):
        self.values.pop(name, None)


class FakeSession:
    is_authenticated = True

    def dumps(self):
        return "token-json"


class FakeGarmin:
    uploads: list[str] = []
    failure: Exception | None = None
    needs_mfa = False

    def __init__(self, email=None, password=None, **_):
        self.client = FakeSession()

    def login(self, tokenstore=None):
        return ("needs_mfa", "state") if self.needs_mfa and tokenstore is None else (None, None)

    def resume_login(self, state, code):
        assert (state, code) == ("state", "123456")

    def upload_activity(self, path):
        if FakeGarmin.failure:
            raise FakeGarmin.failure
        FakeGarmin.uploads.append(path)
        return {"detailedImportResult": {"successes": [{"internalId": 42}]}}


class Conflict(GarminConnectConnectionError):
    class response:
        status_code = 409


@pytest.fixture
def setup(tmp_path):
    FakeGarmin.uploads, FakeGarmin.failure, FakeGarmin.needs_mfa = [], None, False
    database = Database(":memory:")
    store = MemoryStore()
    service = GarminService(database, store, FakeGarmin, clock=lambda: 5000.0)
    fit = tmp_path / "a.fit"
    fit.write_bytes(b"x")
    activity = {"id": "a1", "status": "completed", "started_at": 1.0, "simulated": False, "fit_file_path": str(fit)}
    database.create_activity(activity)
    return service, database, store, activity


def connect(service, auto=True):
    asyncio.run(service.connect("rider@example.test", "pw"))
    service.set_auto_upload(auto)


def test_nothing_is_queued_or_contacted_until_enabled(setup):
    service, database, store, activity = setup
    assert service.queue_completed(activity) is False
    asyncio.run(service.sync(force=True))
    assert database.sync_entries() == [] and store.values == {}


def test_session_is_kept_in_the_keyring_only_and_upload_happens_once(setup):
    service, database, store, activity = setup
    connect(service)
    assert store.values == {"garmin-session": "token-json"}
    assert "pw" not in str(database.setting("garmin"))
    assert service.queue_completed(activity) and service.queue_completed(activity)
    asyncio.run(service.sync(force=True))
    asyncio.run(service.sync(force=True))
    assert len(FakeGarmin.uploads) == 1
    assert database.sync_entry("a1")["remote_activity_id"] == "42"
    assert database.activity("a1")["sync_status"] == "uploaded"


def test_mfa_flow(setup):
    service, *_ = setup
    FakeGarmin.needs_mfa = True
    assert asyncio.run(service.connect("rider@example.test", "pw"))["mfa_pending"]
    assert asyncio.run(service.submit_mfa("123456"))["connected"]


def test_failures_keep_the_activity_and_retry_later(setup):
    service, database, _, activity = setup
    connect(service)
    service.queue_completed(activity)
    for failure, status in ((GarminConnectConnectionError("down"), "failed"), (GarminConnectTooManyRequestsError("slow"), "pending")):
        FakeGarmin.failure = failure
        asyncio.run(service.sync(force=True))
        assert database.sync_entry("a1")["status"] == status
        assert database.activity("a1") is not None
    FakeGarmin.failure = None
    asyncio.run(service.sync())
    assert database.sync_entry("a1")["status"] == "pending"
    asyncio.run(service.sync(force=True))
    assert database.sync_entry("a1")["status"] == "uploaded"


def test_garmin_conflict_counts_as_already_uploaded(setup):
    service, database, _, activity = setup
    connect(service)
    service.queue_completed(activity)
    FakeGarmin.failure = Conflict("409")
    asyncio.run(service.sync(force=True))
    assert database.sync_entry("a1")["status"] == "duplicate"


def test_simulated_rides_never_leave_the_machine(setup):
    service, _, _, activity = setup
    connect(service)
    assert service.queue_completed({**activity, "simulated": True}) is False
    with pytest.raises(GarminError):
        service.queue({**activity, "simulated": True})


def test_disabling_deletes_the_session_but_keeps_activities(setup):
    service, database, store, _ = setup
    connect(service)
    service.disable()
    assert store.values == {} and not service.status()["connected"]
    assert database.activity("a1")


def test_past_rides_can_be_uploaded_later_and_only_once(setup):
    service, database, _, activity = setup
    database.create_activity({**activity, "id": "simulated", "simulated": True})
    connect(service, auto=False)
    for _ in range(2):
        service.queue_missing(database.activities())
        asyncio.run(service.sync(force=True))
    assert len(FakeGarmin.uploads) == 1
    assert {a["id"]: a["sync_status"] for a in database.activities()} == {"a1": "uploaded", "simulated": None}


def test_pending_counts_every_ride_that_is_not_on_garmin_yet(setup):
    service, database, _, activity = setup
    database.create_activity({**activity, "id": "a2"})
    database.create_activity({**activity, "id": "simulated", "simulated": True})
    connect(service, auto=False)
    assert service.status()["pending"] == 2
    service.queue(database.activity("a1"))
    asyncio.run(service.sync(force=True))
    assert (service.status()["uploaded"], service.status()["pending"]) == (1, 1)


def test_asking_again_retries_an_upload_that_was_marked_invalid(setup, tmp_path):
    service, database, store, activity = setup
    connect(service, auto=False)
    missing = activity["fit_file_path"]
    database.update_activity("a1", fit_file_path=str(tmp_path / "gone.fit"))
    service.queue(database.activity("a1"))
    asyncio.run(service.sync(force=True))
    assert database.sync_entry("a1")["status"] == "invalid"
    database.update_activity("a1", fit_file_path=missing)
    service.queue(database.activity("a1"))
    asyncio.run(service.sync(force=True))
    assert database.sync_entry("a1")["status"] == "uploaded"
    assert FakeGarmin.uploads == [missing]
