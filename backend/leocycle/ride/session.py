from __future__ import annotations

import logging
import shutil
import sqlite3
import time
import uuid
from collections.abc import Callable
from datetime import datetime
from pathlib import Path

from ..activities.ftp import estimate_ftp
from ..config import Config
from ..cycling_engine.erg import ErgController, ResistanceErgController
from ..cycling_engine.physics import AERO_PROFILES, AIR_DENSITY, ROLLING_PROFILES, RiderParams, step_speed
from ..cycling_engine.stats import (
    KCAL_PER_KJ,
    NormalizedPower,
    RollingAverage,
    Totals,
    heart_zone,
    power_zone,
)
from ..cycling_engine.trainer_control import GradeController
from ..database.db import Database
from ..devices.manager import DeviceManager
from ..fit.export import encode_activity
from ..gamification.progress import Progress, facts_for
from ..gamification.rules import MIN_RIDE_METERS, TracePoint
from ..i18n import N_, tr
from ..models import (
    LOST,
    UNAVAILABLE,
    ConnectionState,
    DeviceError,
    DeviceKind,
    NotFound,
    Quality,
    Reading,
    RideError,
)
from ..workouts.executor import WorkoutExecutor
from ..workouts.model import assumed_ftp, flatten
from ..world.routes import Route, load_route

log = logging.getLogger(__name__)

MAX_TICK_SECONDS = 0.5
UNATTENDED_PAUSE_SECONDS = 30.0
LOW_DISK_BYTES = 200 * 1024 * 1024
OPEN_STATES = ("recording", "paused")
PROGRESS_CHECK_SECONDS = 10
FINISH_TOLERANCE_M = 0.01

KIND_NAMES = {DeviceKind.TRAINER: N_("Trainer"), DeviceKind.POWER_METER: N_("Power meter"), DeviceKind.HEART_RATE: N_("Heart rate sensor")}

Emit = Callable[[dict], None]


def rider_params(profile: dict) -> RiderParams:
    return RiderParams(
        rider_weight_kg=profile["weight_kg"],
        bike_weight_kg=profile["bike_weight_kg"],
        crr=ROLLING_PROFILES[profile.get("rolling_profile", "asphalt")],
        cda=AERO_PROFILES[profile.get("aero_profile", "hoods")],
        max_speed_ms=profile.get("max_speed_kmh", 80) / 3.6,
    )


class Ride:
    def __init__(self, activity: dict, route: Route, profile: dict, executor: WorkoutExecutor | None, erg: bool) -> None:
        self.activity = activity
        self.route = route
        self.params = rider_params(profile)
        self.ftp: float | None = activity["ftp_at_activity"]
        self.workout_ftp = float(self.ftp or assumed_ftp(profile["weight_kg"]))
        self.max_hr = profile.get("max_hr")
        self.executor = executor
        self.erg = erg
        self.speed = 0.0
        self.distance = 0.0
        self.elapsed = 0.0
        self.ascent = 0.0
        self.height = route.elevation_at(activity["route_start_m"])
        self.next_record_at = 1.0
        self.power = Totals()
        self.heart = Totals()
        self.cadence = Totals()
        self.normalized = NormalizedPower()
        self.rolling = {3: RollingAverage(3), 10: RollingAverage(10), 30: RollingAverage(30)}
        self.trace: list[TracePoint] = []
        self.announced: set[str] = set()

    @property
    def position(self) -> float:
        return self.activity["route_start_m"] + self.distance

    @property
    def finished(self) -> bool:
        return self.route.spec.one_way and self.position >= self.route.spec.length_m - FINISH_TOLERANCE_M

    @property
    def grade(self) -> float:
        return 0.0 if self.finished else self.route.grade_at(self.position)

    def accumulate(self, record: dict) -> None:
        self.power.add(record.get("power"))
        self.heart.add(record.get("heart_rate"))
        self.cadence.add(record.get("cadence") or None)
        self.normalized.add_second(record.get("power"))
        self.trace.append((record["elapsed"], record["virtual_distance"], (record.get("data_quality") or {}).get("power") == "ok"))

    def aggregates(self) -> dict:
        normalized = self.normalized.value
        average = self.power.average
        return {
            "duration_seconds": round(self.elapsed, 1),
            "distance_meters": round(self.distance, 1),
            "elevation_gain_meters": round(self.ascent, 1),
            "average_power": None if average is None else round(average, 1),
            "maximum_power": self.power.maximum,
            "normalized_power": None if normalized is None else round(normalized, 1),
            "variability_index": round(normalized / average, 2) if normalized and average else None,
            "average_heart_rate": None if self.heart.average is None else round(self.heart.average, 1),
            "maximum_heart_rate": self.heart.maximum,
            "average_speed": self.distance / self.elapsed if self.elapsed else None,
            "average_cadence": None if self.cadence.average is None else round(self.cadence.average, 1),
            "work_kj": round(self.power.total / 1000, 1),
        }


class RideService:
    def __init__(
        self,
        config: Config,
        database: Database,
        devices: DeviceManager,
        emit: Emit = lambda message: None,
        clock: Callable[[], float] = time.monotonic,
        wall: Callable[[], float] = time.time,
    ) -> None:
        self.config = config
        self.database = database
        self.progress = Progress(database)
        self.devices = devices
        self.emit = emit
        self.clock = clock
        self.wall = wall
        self.on_completed: Callable[[dict], None] = lambda activity: None
        self.state = "idle"
        self.pause_reason: str | None = None
        self.ride: Ride | None = None
        self.grade_control = GradeController()
        self.erg_control = ErgController()
        self.resistance_control = ResistanceErgController()
        self._lost: set[DeviceKind] = set()
        self._unattended_since: float | None = None
        self._last_trainer_warning = float("-inf")
        self._controlled_step: int | None = None
        self._unload_pending = False
        devices.listeners.append(self._device_changed)
        devices.sample_listeners.append(self._sampled)
        self.mark_interrupted()

    def mark_interrupted(self) -> None:
        for activity in self.database.activities():
            if activity["status"] in OPEN_STATES:
                self.database.update_activity(activity["id"], status="interrupted")

    def interrupted(self) -> list[dict]:
        return [a for a in self.database.activities() if a["status"] == "interrupted"]

    def _require_profile(self) -> dict:
        profile = self.database.profile()
        if not profile:
            raise RideError(tr("Please save your body weight and bike weight in the settings first."))
        return profile

    def start(self, route_id: str, start_m: float = 0.0, workout: dict | None = None, erg: bool = False) -> dict:
        if self.state != "idle":
            raise RideError(tr("A ride is already in progress."))
        profile = self._require_profile()
        route = load_route(route_id)
        power_meter = self.devices.power_meter
        if not power_meter or power_meter.state != ConnectionState.CONNECTED:
            raise RideError(tr("No power meter connected. You cannot ride without a power measurement."))
        now = self.wall()
        simulated = any(a.simulated for a in self.devices.adapters.values())
        name = workout["name"] if workout else f"Free Ride – {route.spec.title()}"
        activity: dict = {
            "id": uuid.uuid4().hex,
            "name": f"{name} (Simulation)" if simulated else name,
            "activity_type": "virtual_ride",
            "status": "recording",
            "started_at": now,
            "ended_at": None,
            "ftp_at_activity": profile.get("ftp_watts"),
            "workout_id": workout["id"] if workout else None,
            "workout_steps": workout["steps"] if workout else None,
            "workout_name": workout["name"] if workout else None,
            "erg": bool(workout and erg),
            "world_region_id": route.spec.region,
            "route_id": route.spec.id,
            "route_start_m": route.clamp(float(start_m)),
            "fit_file_path": None,
            "simulated": simulated,
        }
        self.ride = Ride(activity, route, profile, self._executor(activity, profile), activity["erg"])
        self.ride.activity.update(self.ride.aggregates())
        self.database.create_activity(self.ride.activity)
        if workout and not workout["id"].startswith("builtin-"):
            self.database.touch_workout(workout["id"])
        self.database.set_setting("recent_workouts", self._recent(workout))
        self._reset_control()
        self.state = "running"
        self.pause_reason = None
        self._lost = set()
        self._announce()
        self._check_disk()
        if not self.devices.trainer or self.devices.trainer.state != ConnectionState.CONNECTED:
            self._warn(tr("No trainer connected: resistance is not controlled."))
        return self.ride.activity

    def _recent(self, workout: dict | None) -> list[dict]:
        recent = self.database.setting("recent_workouts", [])
        if not workout:
            return recent
        entry = {"id": workout["id"], "name": workout["name"]}
        return [entry, *[r for r in recent if r["id"] != workout["id"]]][:5]

    def _executor(self, activity: dict, profile: dict) -> WorkoutExecutor | None:
        if not activity.get("workout_steps"):
            return None
        return WorkoutExecutor(
            activity["workout_id"], activity["workout_name"], flatten(activity["workout_steps"]),
            activity["ftp_at_activity"] or assumed_ftp(profile["weight_kg"]),
        )

    def _reset_control(self) -> None:
        self.grade_control.reset()
        self.erg_control.reset()
        self.resistance_control.reset()
        self._controlled_step = None

    def _current(self) -> Ride:
        if self.ride is None:
            raise RideError(tr("No ride is in progress."))
        return self.ride

    async def make_trainer_safe(self) -> None:
        trainer = self.devices.trainer
        if trainer:
            try:
                await trainer.make_safe()
            except DeviceError as exc:
                self._warn(tr("Could not unload the trainer: {error}", error=exc.message))

    def pause(self, reason: str = "user") -> None:
        ride = self._current()
        if self.state != "running":
            return
        self.state = "paused"
        self.pause_reason = reason
        self._unload_pending = reason == "unattended"
        ride.speed = 0.0
        self.database.add_event(ride.activity["id"], self.wall(), "pause", reason)
        self._save(status="paused")
        self._announce()

    def resume(self) -> None:
        ride = self._current()
        if self.state != "paused":
            raise RideError(tr("The ride is not paused."))
        trainer = self.devices.trainer
        if self.pause_reason == "trainer_lost" and (not trainer or trainer.state != ConnectionState.CONNECTED):
            raise RideError(tr("The trainer is not connected again yet."))
        self._reset_control()
        self.state = "running"
        self.pause_reason = None
        self._unattended_since = None
        self.database.add_event(ride.activity["id"], self.wall(), "resume")
        self._save(status="recording")
        self._announce()

    def finish(self) -> dict:
        ride = self._current()
        activity_id = ride.activity["id"]
        workout_completed = bool(ride.executor and ride.executor.finished)
        self._save(status="completed", ended_at=self.wall(), workout_completed=workout_completed)
        announced = ride.announced
        self.state = "idle"
        self.pause_reason = None
        self.ride = None
        activity = self.database.activity(activity_id)
        assert activity is not None
        self.database.update_activity(activity_id, ftp_estimate=estimate_ftp(activity, self.database.records(activity_id)))
        activity = self.database.activity(activity_id) or activity
        try:
            activity = self.export_fit(activity_id)
        except Exception:
            log.exception("fit export failed")
            self._warn(tr("Activity saved, but the FIT file could not be generated. Try exporting again later."))
        self._announce()
        self.on_completed(activity)
        if self.progress.enabled():
            messages = self.progress.record(announced)
            if messages:
                return {**activity, "progress": {"messages": messages}}
        return activity

    def with_ftp_estimate(self, activity: dict) -> dict:
        if "ftp_estimate" in activity or activity["status"] not in ("completed", "incomplete"):
            return activity
        estimate = estimate_ftp(activity, self.database.records(activity["id"]))
        self.database.update_activity(activity["id"], ftp_estimate=estimate)
        return self.database.activity(activity["id"]) or activity

    def discard(self) -> None:
        ride = self._current()
        self.database.delete_activity(ride.activity["id"])
        self.state = "idle"
        self.ride = None
        self._announce()

    def export_fit(self, activity_id: str) -> dict:
        activity = self.database.activity(activity_id)
        if activity is None:
            raise NotFound(tr("Activity not found."))
        if activity["status"] in OPEN_STATES or activity["status"] == "interrupted":
            raise RideError(tr("The activity is not finished yet."))
        data = encode_activity(
            activity, self.database.records(activity_id), self.database.events(activity_id), self._device_names()
        )
        stamp = datetime.fromtimestamp(activity["started_at"]).strftime("%Y%m%d-%H%M%S")
        suffix = "-unvollstaendig" if activity["status"] == "incomplete" else ""
        path = self.config.fit_dir / f"leocycle-{stamp}-{activity_id[:6]}{suffix}.fit"
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = path.with_suffix(".tmp")
        temporary.write_bytes(data)
        temporary.replace(path)
        updated = self.database.update_activity(activity_id, fit_file_path=str(path))
        assert updated is not None
        return self.database.activity(activity_id) or updated

    def delete_activity(self, activity_id: str) -> None:
        if self.ride and self.ride.activity["id"] == activity_id:
            raise RideError(tr("The ride in progress cannot be deleted."))
        activity = self.database.activity(activity_id)
        if activity is None:
            raise NotFound(tr("Activity not found."))
        if activity.get("fit_file_path"):
            Path(activity["fit_file_path"]).unlink(missing_ok=True)
        self.database.delete_activity(activity_id)

    def _device_names(self) -> list[str]:
        return [a.device.name for a in self.devices.adapters.values() if a.device]

    def recover(self, activity_id: str, action: str) -> dict | None:
        activity = self.database.activity(activity_id)
        if activity is None or activity["status"] != "interrupted":
            raise NotFound(tr("No interrupted activity with this ID."))
        if action == "discard":
            self.database.delete_activity(activity_id)
            return None
        if action == "save":
            records = self.database.records(activity_id)
            ended = records[-1]["timestamp"] if records else activity["started_at"]
            self.database.update_activity(activity_id, status="incomplete", ended_at=ended)
            return self.export_fit(activity_id)
        if action != "resume":
            raise RideError(tr("Unknown recovery action."))
        if self.state != "idle":
            raise RideError(tr("A ride is already in progress."))
        profile = self._require_profile()
        activity.pop("sync_status", None)
        route = load_route(activity["route_id"])
        ride = Ride(activity, route, profile, self._executor(activity, profile), activity.get("erg", False))
        for record in self.database.records(activity_id):
            step_seconds = record["elapsed"] - ride.elapsed
            step_meters = record["virtual_distance"] - ride.distance
            ride.elapsed, ride.distance = record["elapsed"], record["virtual_distance"]
            ride.ascent = record.get("ascent", ride.ascent)
            ride.accumulate(record)
            if ride.executor:
                ride.executor.advance(step_seconds, step_meters)
        ride.height = route.elevation_at(ride.position)
        ride.next_record_at = ride.elapsed + 1.0
        self.ride = ride
        records = self.database.records(activity_id)
        stopped_at = records[-1]["timestamp"] if records else activity["started_at"]
        self.database.add_event(activity_id, stopped_at + 1, "pause", "interrupted")
        self.state = "paused"
        self.pause_reason = "recovered"
        self._save(status="paused")
        self._announce()
        return ride.activity

    def _readings(self) -> tuple[Reading, Reading, Reading]:
        meter, heart = self.devices.power_meter, self.devices.heart_rate
        power = meter.get_power() if meter else (LOST if DeviceKind.POWER_METER in self._lost else UNAVAILABLE)
        cadence = meter.get_cadence() if meter else UNAVAILABLE
        pulse = heart.get_heart_rate() if heart else UNAVAILABLE
        return power, pulse, cadence

    def tick(self, dt: float, clients: int = 1) -> None:
        ride = self.ride
        if ride is None or self.state != "running":
            return
        if clients == 0:
            self._unattended_since = self._unattended_since or self.clock()
            if self.clock() - self._unattended_since >= UNATTENDED_PAUSE_SECONDS:
                self.pause("unattended")
                return
        else:
            self._unattended_since = None
        dt = min(max(dt, 0.0), MAX_TICK_SECONDS)
        power, pulse, cadence = self._readings()
        now = self.clock()
        for window in ride.rolling.values():
            window.add(now, power.value)
        before = ride.speed
        ride.speed = step_speed(ride.speed, power.value or 0.0, ride.grade, ride.params, dt)
        travelled = (before + ride.speed) / 2 * dt
        if ride.route.spec.one_way:
            remaining = max(ride.route.spec.length_m - ride.position, 0.0)
            if travelled >= remaining:
                travelled, ride.speed = remaining, 0.0
        ride.distance += travelled
        ride.elapsed += dt
        height = ride.route.elevation_at(ride.position)
        ride.ascent += max(height - ride.height, 0.0)
        ride.height = height
        if ride.executor:
            index = ride.executor.index
            ride.executor.advance(dt, travelled)
            if ride.executor.index != index:
                self.emit({"type": "workout_state", "timestamp": self.wall(), "workout": ride.executor.snapshot()})
        if ride.elapsed + 1e-6 >= ride.next_record_at:
            ride.next_record_at += 1.0
            self._record(ride, power, pulse, cadence)

    def _record(self, ride: Ride, power: Reading, pulse: Reading, cadence: Reading) -> None:
        trainer = self.devices.trainer
        record = {
            "timestamp": self.wall(),
            "elapsed": round(ride.elapsed, 2),
            "power": power.value,
            "heart_rate": pulse.value,
            "cadence": cadence.value,
            "trainer_power": trainer.status.reported_power if trainer else None,
            "virtual_speed": round(ride.speed, 3),
            "virtual_distance": round(ride.distance, 2),
            "grade": round(ride.grade, 2),
            "elevation": round(ride.height, 2),
            "ascent": round(ride.ascent, 2),
            "step_index": ride.executor.index if ride.executor else None,
            "data_quality": {
                name: (Quality.ESTIMATED if ride.activity["simulated"] and reading.quality == Quality.OK else reading.quality).value
                for name, reading in (("power", power), ("heart_rate", pulse), ("cadence", cadence))
            },
        }
        ride.accumulate(record)
        try:
            self.database.add_record(ride.activity["id"], record)
            self._save()
        except sqlite3.Error as exc:
            log.error("recording failed: %s", exc)
            self._warn(tr("Recording failed: the database cannot be written. Check free disk space."))
        if int(ride.elapsed) % 60 == 0:
            self._check_disk()
        if int(ride.elapsed) % PROGRESS_CHECK_SECONDS == 0:
            self._check_progress(ride)

    def _check_progress(self, ride: Ride) -> None:
        if ride.activity["simulated"] or ride.distance < MIN_RIDE_METERS or not self.progress.enabled():
            return
        facts = facts_for(
            {**ride.activity, **ride.aggregates(), "workout_completed": bool(ride.executor and ride.executor.finished)},
            ride.trace,
        )
        for message in self.progress.live(facts, ride.announced):
            self.emit({"type": "notice", "timestamp": self.wall(), "message": message})

    def _save(self, **changes: object) -> None:
        ride = self._current()
        ride.activity.update(ride.aggregates())
        ride.activity.update(changes)
        self.database.update_activity(ride.activity["id"], **ride.activity)

    def _check_disk(self) -> None:
        self.config.data_dir.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(self.config.data_dir).free < LOW_DISK_BYTES:
            self._warn(tr("Disk space is running low (less than 200 MB free)."))

    async def control_trainer(self) -> None:
        if self._unload_pending:
            self._unload_pending = False
            await self.make_trainer_safe()
        ride, trainer = self.ride, self.devices.trainer
        if ride is None or self.state != "running" or not trainer or trainer.state != ConnectionState.CONNECTED:
            return
        now = self.clock()
        capabilities = trainer.status.capabilities
        target = ride.executor.target_watts() if ride.executor and ride.erg else None
        try:
            if target is not None and (capabilities.target_power or capabilities.resistance):
                if self._controlled_step is None:
                    self.erg_control.reset()
                    self.resistance_control.reset()
                self._controlled_step = ride.executor.index if ride.executor else 0
                measured = ride.rolling[3].value if self._readings()[0].value is not None else None
                if capabilities.target_power:
                    watts = self.erg_control.update(target, measured, now)
                    if watts is not None:
                        await trainer.set_target_power(watts)
                else:
                    level = self.resistance_control.update(target, measured, now)
                    if level is not None:
                        await trainer.set_resistance(level)
                return
            if self._controlled_step is not None:
                self.grade_control.reset()
                self._controlled_step = None
            if capabilities.simulation:
                grade = self.grade_control.update(ride.grade, now)
                if grade is not None:
                    cw = 0.5 * AIR_DENSITY * ride.params.cda
                    await trainer.set_simulation_grade(grade, ride.params.crr, cw, ride.params.mass)
        except DeviceError as exc:
            self.grade_control.reset()
            self.erg_control.reset()
            if now - self._last_trainer_warning > 10:
                self._last_trainer_warning = now
                self._warn(exc.message)

    def _sampled(self, kind: str, value: float) -> None:
        if self.ride is None or self.state != "running":
            return
        try:
            self.database.add_sample(self.ride.activity["id"], self.wall(), kind, value)
        except sqlite3.Error:
            log.warning("could not store a %s sample", kind)

    def _device_changed(self, kind: DeviceKind, previous: ConnectionState, current: ConnectionState) -> None:
        self.emit({"type": "device_status", "timestamp": self.wall(), "devices": self.devices.status()})
        if current == ConnectionState.LOST and kind not in self._lost:
            self._lost.add(kind)
            self.emit({"type": "connection_lost", "timestamp": self.wall(), "device": kind.value})
            self._warn(tr("{device} lost the connection.", device=tr(KIND_NAMES[kind])))
            if self.ride:
                self.database.add_event(self.ride.activity["id"], self.wall(), "connection_lost", kind.value)
                if kind == DeviceKind.TRAINER and self.state == "running":
                    self.pause("trainer_lost")
        if current == ConnectionState.CONNECTED and kind == DeviceKind.TRAINER:
            self._reset_control()
        if current == ConnectionState.CONNECTED and kind in self._lost:
            self._lost.discard(kind)
            self.emit({"type": "connection_restored", "timestamp": self.wall(), "device": kind.value})
            if kind == DeviceKind.TRAINER:
                self._reset_control()
            if self.ride:
                self.database.add_event(self.ride.activity["id"], self.wall(), "connection_restored", kind.value)

    def _warn(self, message: str) -> None:
        self.emit({"type": "warning", "timestamp": self.wall(), "message": message})

    def _announce(self) -> None:
        self.emit({"type": "activity_state", "timestamp": self.wall(), **self.snapshot()})

    def snapshot(self) -> dict:
        ride = self.ride
        return {
            "state": self.state,
            "pause_reason": self.pause_reason,
            "activity_id": ride.activity["id"] if ride else None,
            "route_id": ride.route.spec.id if ride else None,
            "erg": ride.erg if ride else False,
        }

    def telemetry(self) -> dict:
        power, pulse, cadence = self._readings()
        message: dict = {
            "type": "telemetry",
            "timestamp": self.wall(),
            **self.snapshot(),
            "power": power.value,
            "heart_rate": pulse.value,
            "cadence": cadence.value,
            "quality": {"power": power.quality.value, "heart_rate": pulse.quality.value, "cadence": cadence.quality.value},
            "simulated": any(a.simulated for a in self.devices.adapters.values()),
        }
        ride = self.ride
        if ride is None:
            return message
        totals = ride.aggregates()
        message.update(
            {
                "power_3s": ride.rolling[3].value,
                "power_10s": ride.rolling[10].value,
                "power_30s": ride.rolling[30].value,
                "average_power": totals["average_power"],
                "normalized_power": totals["normalized_power"],
                "variability_index": totals["variability_index"],
                "kcal": round(ride.power.total / 1000 * KCAL_PER_KJ, 1),
                "power_zone": power_zone(ride.rolling[3].value, ride.ftp),
                "heart_zone": heart_zone(pulse.value, ride.max_hr),
                "speed": ride.speed * 3.6,
                "average_speed": ride.distance / ride.elapsed * 3.6 if ride.elapsed else 0.0,
                "distance": ride.distance,
                "position": ride.route.clamp(ride.position),
                "finished": ride.finished,
                "elapsed_time": ride.elapsed,
                "grade": ride.grade,
                "elevation": ride.height,
                "ascent": ride.ascent,
                "ftp": ride.workout_ftp,
                "workout": ride.executor.snapshot() if ride.executor else None,
            }
        )
        return message
