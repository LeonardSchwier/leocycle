from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from garminconnect import (
    Garmin,
    GarminConnectAuthenticationError,
    GarminConnectConnectionError,
    GarminConnectInvalidFileFormatError,
    GarminConnectTooManyRequestsError,
)

from ..database.db import Database
from ..i18n import tr
from ..models import GarminError
from ..security.secrets import SecretStore

log = logging.getLogger(__name__)

TOKEN_NAME = "garmin-session"
MAX_BACKOFF = 6 * 3600
RETRYABLE = ("pending", "failed")
UPLOADED = ("uploaded", "duplicate")


def _uploadable(activity: dict) -> bool:
    finished = activity["status"] in ("completed", "incomplete")
    return finished and not activity.get("simulated") and bool(activity.get("fit_file_path"))


def _status_code(error: BaseException) -> int | None:
    current: BaseException | None = error
    while current is not None:
        response = getattr(current, "response", None)
        code = getattr(response, "status_code", None)
        if code is not None:
            return code
        current = current.__cause__
    return None


class GarminService:
    def __init__(
        self,
        database: Database,
        store: SecretStore | None = None,
        client_factory: Callable[..., Any] = Garmin,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.database = database
        self.store = store or SecretStore()
        self.client_factory = client_factory
        self.clock = clock
        self._mfa: tuple[Any, Any] | None = None
        self._lock = asyncio.Lock()

    @property
    def settings(self) -> dict:
        return self.database.setting("garmin", {"enabled": False, "auto_upload": False, "connected": False})

    def _update(self, **changes: Any) -> None:
        self.database.set_setting("garmin", {**self.settings, **changes})

    def status(self) -> dict:
        entries = self.database.sync_entries()
        return {
            **self.settings,
            "mfa_pending": self._mfa is not None,
            "pending": sum(_uploadable(a) and a["sync_status"] not in UPLOADED for a in self.database.activities()),
            "uploaded": sum(e["status"] in UPLOADED for e in entries),
            "last_error": next((e["last_error"] for e in entries if e["last_error"]), None),
        }

    async def connect(self, email: str, password: str) -> dict:
        client = self.client_factory(email, password, return_on_mfa=True)
        try:
            outcome, state = await asyncio.to_thread(client.login)
        except GarminConnectAuthenticationError as exc:
            raise GarminError(tr("Sign-in failed: wrong email or password.")) from exc
        except GarminConnectTooManyRequestsError as exc:
            raise GarminError(tr("Garmin is limiting sign-in attempts. Please try again later.")) from exc
        except GarminConnectConnectionError as exc:
            raise GarminError(tr("Garmin Connect cannot be reached.")) from exc
        if outcome == "needs_mfa":
            self._mfa = (client, state)
            self._update(enabled=True)
        else:
            self._remember(client)
        return self.status()

    async def submit_mfa(self, code: str) -> dict:
        if self._mfa is None:
            raise GarminError(tr("No verification code is expected."))
        client, state = self._mfa
        try:
            await asyncio.to_thread(client.resume_login, state, code)
        except (GarminConnectAuthenticationError, GarminConnectConnectionError, GarminConnectTooManyRequestsError) as exc:
            raise GarminError(tr("The verification code was not accepted.")) from exc
        self._mfa = None
        self._remember(client)
        return self.status()

    def _remember(self, client: Any) -> None:
        self.store.set(TOKEN_NAME, client.client.dumps())
        self._update(enabled=True, connected=True)

    def set_auto_upload(self, value: bool) -> dict:
        if value and not self.settings["connected"]:
            raise GarminError(tr("Connect to Garmin Connect first."))
        self._update(auto_upload=value)
        return self.status()

    def disable(self) -> dict:
        self._mfa = None
        if self.settings["enabled"]:
            self.store.delete(TOKEN_NAME)
        self._update(enabled=False, auto_upload=False, connected=False)
        return self.status()

    def queue_completed(self, activity: dict) -> bool:
        settings = self.settings
        if not (settings["enabled"] and settings["auto_upload"]):
            return False
        if activity.get("simulated") or activity.get("status") != "completed" or not activity.get("fit_file_path"):
            return False
        self.database.queue_sync(activity["id"])
        return True

    def queue_missing(self, activities: list[dict]) -> None:
        if not self.settings["connected"]:
            raise GarminError(tr("Garmin is not connected."))
        for activity in activities:
            if _uploadable(activity):
                self.database.queue_sync(activity["id"])

    def queue(self, activity: dict) -> None:
        if not self.settings["connected"]:
            raise GarminError(tr("Garmin is not connected."))
        if activity.get("simulated"):
            raise GarminError(tr("Simulated rides are never sent to Garmin."))
        if not activity.get("fit_file_path"):
            raise GarminError(tr("This activity has no FIT file yet."))
        self.database.queue_sync(activity["id"], retry_invalid=True)

    def _due(self, entry: dict, force: bool) -> bool:
        if entry["status"] not in RETRYABLE:
            return False
        if force or not entry["last_attempt_at"]:
            return True
        return self.clock() - entry["last_attempt_at"] >= min(60 * 2 ** entry["attempts"], MAX_BACKOFF)

    async def sync(self, force: bool = False) -> dict:
        async with self._lock:
            if not self.settings["connected"]:
                return self.status()
            due = [e for e in self.database.sync_entries() if self._due(e, force)]
            if not due:
                return self.status()
            client = await self._session()
            if client is None:
                return self.status()
            for entry in due:
                if not await self._upload(client, entry):
                    break
            if client.client.is_authenticated:
                self.store.set(TOKEN_NAME, client.client.dumps())
            return self.status()

    async def _session(self) -> Any | None:
        token = self.store.get(TOKEN_NAME)
        if not token:
            self._update(connected=False)
            return None
        client = self.client_factory()
        try:
            await asyncio.to_thread(client.login, token)
        except GarminConnectAuthenticationError:
            self._update(connected=False)
            return None
        except (GarminConnectConnectionError, GarminConnectTooManyRequestsError) as exc:
            log.info("garmin unreachable: %s", type(exc).__name__)
            return None
        return client

    async def _upload(self, client: Any, entry: dict) -> bool:
        activity = self.database.activity(entry["activity_id"])
        path = activity and activity.get("fit_file_path")
        attempts = entry["attempts"] + 1
        if not path or not Path(path).is_file():
            self.database.update_sync(entry["activity_id"], status="invalid", attempts=attempts, last_error=tr("FIT file is missing."))
            return True
        self.database.update_sync(entry["activity_id"], status="uploading", attempts=attempts, last_attempt_at=self.clock())
        try:
            result = await asyncio.to_thread(client.upload_activity, path)
        except GarminConnectAuthenticationError:
            self._update(connected=False)
            self._failed(entry, "pending", tr("Session expired. Please sign in again."))
            return False
        except GarminConnectTooManyRequestsError:
            self._failed(entry, "pending", tr("Upload limit reached. Will retry later."))
            return False
        except GarminConnectInvalidFileFormatError:
            self._failed(entry, "invalid", tr("Garmin rejects the FIT file."))
            return True
        except GarminConnectConnectionError as exc:
            if _status_code(exc) == 409:
                self.database.update_sync(entry["activity_id"], status="duplicate", uploaded_at=self.clock(), last_error=None)
                return True
            self._failed(entry, "failed", tr("Upload failed (HTTP {status}).", status=_status_code(exc) or "-"))
            return True
        detail = (result or {}).get("detailedImportResult", {}) if isinstance(result, dict) else {}
        successes = detail.get("successes") or [{}]
        remote = successes[0].get("internalId")
        self.database.update_sync(
            entry["activity_id"], status="uploaded", uploaded_at=self.clock(), last_error=None,
            remote_activity_id=None if remote is None else str(remote),
        )
        return True

    def _failed(self, entry: dict, status: str, message: str) -> None:
        self.database.update_sync(entry["activity_id"], status=status, last_error=message)

    def recover_stuck(self) -> None:
        for entry in self.database.sync_entries():
            if entry["status"] == "uploading":
                self._failed(entry, "failed", tr("The upload was interrupted. Garmin detects duplicates on retry."))
