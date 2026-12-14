from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  bluetooth_identifier TEXT NOT NULL,
  device_type TEXT NOT NULL,
  name TEXT NOT NULL,
  service_uuids TEXT NOT NULL,
  last_connected_at TEXT NOT NULL,
  auto_connect INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (bluetooth_identifier, device_type)
);
CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  source_format TEXT NOT NULL,
  steps TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  started_at REAL NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  timestamp REAL NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS records_by_activity ON records(activity_id, timestamp);
CREATE TABLE IF NOT EXISTS samples (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  timestamp REAL NOT NULL,
  kind TEXT NOT NULL,
  value REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS samples_by_activity ON samples(activity_id, timestamp);
CREATE TABLE IF NOT EXISTS events (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  timestamp REAL NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS garmin_sync (
  activity_id TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  upload_id TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at REAL,
  uploaded_at REAL,
  remote_activity_id TEXT,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS progress_rides (
  activity_id TEXT PRIMARY KEY,
  ended_at REAL NOT NULL,
  distance_m REAL NOT NULL,
  ascent_m REAL NOT NULL,
  seconds REAL NOT NULL,
  route_id TEXT NOT NULL,
  route_completed INTEGER NOT NULL,
  workout_completed INTEGER NOT NULL,
  climbs TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ftp_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  changed_at TEXT NOT NULL,
  ftp_watts INTEGER NOT NULL,
  previous_watts INTEGER,
  source TEXT NOT NULL,
  activity_id TEXT
);
"""


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


class Database:
    def __init__(self, path: Path | str) -> None:
        if isinstance(path, Path):
            path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(str(path), check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA foreign_keys = ON")
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.execute("PRAGMA synchronous = NORMAL")
        self._db.executescript(SCHEMA)

    def close(self) -> None:
        self._db.close()

    def _write(self, sql: str, *args: Any) -> int:
        with self._lock, self._db:
            return self._db.execute(sql, args).rowcount

    def _all(self, sql: str, *args: Any) -> list[sqlite3.Row]:
        with self._lock:
            return self._db.execute(sql, args).fetchall()

    def profile(self) -> dict | None:
        rows = self._all("SELECT data, created_at, updated_at FROM profile WHERE id = 1")
        if not rows:
            return None
        return {"gamification": False, **json.loads(rows[0]["data"]), "created_at": rows[0]["created_at"], "updated_at": rows[0]["updated_at"]}

    def save_profile(self, data: dict) -> dict:
        stamp = now_iso()
        self._write(
            "INSERT INTO profile VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
            json.dumps(data), stamp, stamp,
        )
        saved = self.profile()
        assert saved is not None
        return saved

    def setting(self, key: str, default: Any = None) -> Any:
        rows = self._all("SELECT value FROM settings WHERE key = ?", key)
        return json.loads(rows[0]["value"]) if rows else default

    def set_setting(self, key: str, value: Any) -> None:
        self._write("INSERT OR REPLACE INTO settings VALUES (?, ?)", key, json.dumps(value))

    def devices(self) -> list[dict]:
        return [
            {**dict(r), "service_uuids": json.loads(r["service_uuids"]), "auto_connect": bool(r["auto_connect"]), "enabled": bool(r["enabled"])}
            for r in self._all("SELECT * FROM devices ORDER BY last_connected_at DESC")
        ]

    def save_device(self, identifier: str, name: str, kind: str, services: list[str]) -> None:
        self._write(
            "INSERT OR REPLACE INTO devices VALUES (?, ?, ?, ?, ?, 1, 1)",
            identifier, kind, name, json.dumps(services), now_iso(),
        )

    def set_auto_connect(self, identifier: str, kind: str, value: bool) -> None:
        self._write("UPDATE devices SET auto_connect = ? WHERE bluetooth_identifier = ? AND device_type = ?", int(value), identifier, kind)

    def forget_device(self, identifier: str) -> None:
        self._write("DELETE FROM devices WHERE bluetooth_identifier = ?", identifier)

    @staticmethod
    def _workout(row: sqlite3.Row) -> dict:
        return {**dict(row), "steps": json.loads(row["steps"])}

    def workouts(self) -> list[dict]:
        return [self._workout(r) for r in self._all("SELECT * FROM workouts ORDER BY name")]

    def workout(self, workout_id: str) -> dict | None:
        rows = self._all("SELECT * FROM workouts WHERE id = ?", workout_id)
        return self._workout(rows[0]) if rows else None

    def save_workout(self, name: str, description: str, source_format: str, steps: list, workout_id: str | None = None) -> dict:
        workout_id = workout_id or uuid.uuid4().hex
        stamp = now_iso()
        self._write(
            "INSERT INTO workouts VALUES (?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, steps = excluded.steps, updated_at = excluded.updated_at",
            workout_id, name, description, source_format, json.dumps(steps), stamp, stamp,
        )
        saved = self.workout(workout_id)
        assert saved is not None
        return saved

    def touch_workout(self, workout_id: str) -> None:
        self._write("UPDATE workouts SET last_used_at = ? WHERE id = ?", now_iso(), workout_id)

    def delete_workout(self, workout_id: str) -> bool:
        return self._write("DELETE FROM workouts WHERE id = ?", workout_id) > 0

    def add_sample(self, activity_id: str, timestamp: float, kind: str, value: float) -> None:
        self._write("INSERT INTO samples VALUES (?, ?, ?, ?)", activity_id, timestamp, kind, value)

    def samples(self, activity_id: str) -> list[dict]:
        rows = self._all("SELECT timestamp, kind, value FROM samples WHERE activity_id = ? ORDER BY timestamp", activity_id)
        return [dict(r) for r in rows]

    def create_activity(self, activity: dict) -> None:
        self._write(
            "INSERT INTO activities VALUES (?, ?, ?, ?)",
            activity["id"], activity["status"], activity["started_at"], json.dumps(activity),
        )

    def update_activity(self, activity_id: str, **changes: Any) -> dict | None:
        with self._lock:
            current = self.activity(activity_id)
            if current is None:
                return None
            current.pop("sync_status", None)
            current.update(changes)
            self._write("UPDATE activities SET status = ?, data = ? WHERE id = ?", current["status"], json.dumps(current), activity_id)
        return current

    def activity(self, activity_id: str) -> dict | None:
        found = self._activities("WHERE a.id = ?", activity_id)
        return found[0] if found else None

    def activities(self) -> list[dict]:
        return self._activities("")

    def _activities(self, where: str, *args: Any) -> list[dict]:
        rows = self._all(
            f"SELECT a.data, g.status AS sync_status FROM activities a LEFT JOIN garmin_sync g ON g.activity_id = a.id {where} ORDER BY a.started_at DESC",
            *args,
        )
        return [{**json.loads(r["data"]), "sync_status": r["sync_status"]} for r in rows]

    def delete_activity(self, activity_id: str) -> bool:
        with self._lock, self._db:
            self._db.execute("DELETE FROM progress_rides WHERE activity_id = ?", (activity_id,))
            return self._db.execute("DELETE FROM activities WHERE id = ?", (activity_id,)).rowcount > 0

    def add_record(self, activity_id: str, record: dict) -> None:
        self._write("INSERT INTO records VALUES (?, ?, ?)", activity_id, record["timestamp"], json.dumps(record))

    def records(self, activity_id: str) -> list[dict]:
        return [json.loads(r["data"]) for r in self._all("SELECT data FROM records WHERE activity_id = ? ORDER BY timestamp, rowid", activity_id)]

    def add_event(self, activity_id: str, timestamp: float, kind: str, detail: str | None = None) -> None:
        self._write("INSERT INTO events VALUES (?, ?, ?, ?)", activity_id, timestamp, kind, detail)

    def events(self, activity_id: str) -> list[dict]:
        return [dict(r) for r in self._all("SELECT timestamp, kind, detail FROM events WHERE activity_id = ? ORDER BY timestamp, rowid", activity_id)]

    def sync_entry(self, activity_id: str) -> dict | None:
        rows = self._all("SELECT * FROM garmin_sync WHERE activity_id = ?", activity_id)
        return dict(rows[0]) if rows else None

    def sync_entries(self) -> list[dict]:
        return [dict(r) for r in self._all("SELECT * FROM garmin_sync")]

    def queue_sync(self, activity_id: str, retry_invalid: bool = False) -> None:
        self._write(
            "INSERT OR IGNORE INTO garmin_sync (activity_id, upload_id, status) VALUES (?, ?, 'pending')",
            activity_id, uuid.uuid4().hex,
        )
        if retry_invalid:
            self._write(
                "UPDATE garmin_sync SET status = 'pending', attempts = 0, last_error = NULL WHERE activity_id = ? AND status = 'invalid'",
                activity_id,
            )

    def update_sync(self, activity_id: str, **changes: Any) -> None:
        columns = ", ".join(f"{key} = ?" for key in changes)
        self._write(f"UPDATE garmin_sync SET {columns} WHERE activity_id = ?", *changes.values(), activity_id)

    def progress_rides(self) -> list[dict]:
        rows = self._all("SELECT * FROM progress_rides ORDER BY ended_at, activity_id")
        return [
            {**dict(r), "route_completed": bool(r["route_completed"]), "workout_completed": bool(r["workout_completed"]), "climbs": json.loads(r["climbs"])}
            for r in rows
        ]

    def add_progress_ride(self, ride: dict) -> None:
        self._write(
            "INSERT OR IGNORE INTO progress_rides VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ride["activity_id"], ride["ended_at"], ride["distance_m"], ride["ascent_m"], ride["seconds"], ride["route_id"],
            int(ride["route_completed"]), int(ride["workout_completed"]), json.dumps(ride["climbs"]),
        )

    def add_ftp_change(self, watts: int, previous: int | None, activity_id: str | None) -> None:
        self._write(
            "INSERT INTO ftp_history (changed_at, ftp_watts, previous_watts, source, activity_id) VALUES (?, ?, ?, ?, ?)",
            now_iso(), watts, previous, "activity" if activity_id else "manual", activity_id,
        )

    def ftp_history(self, limit: int = 5) -> list[dict]:
        rows = self._all(
            "SELECT h.changed_at, h.ftp_watts, h.previous_watts, h.source, h.activity_id, a.id IS NOT NULL AS ride_exists "
            "FROM ftp_history h LEFT JOIN activities a ON a.id = h.activity_id ORDER BY h.id DESC LIMIT ?",
            limit,
        )
        return [
            {
                "changed_at": r["changed_at"], "ftp_watts": r["ftp_watts"], "previous_watts": r["previous_watts"],
                "source": r["source"], "activity_id": r["activity_id"] if r["ride_exists"] else None,
                "ride_deleted": r["source"] == "activity" and not r["ride_exists"],
            }
            for r in rows
        ]
