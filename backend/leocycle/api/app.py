from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response

from .. import __version__
from ..config import Config
from ..database.db import Database
from ..devices import sim
from ..devices.manager import DeviceManager
from ..garmin.service import GarminService
from ..i18n import DEFAULT_LANGUAGE, language, set_language, tr
from ..models import DeviceError, DeviceKind, GarminError, InvalidWorkout, LeocycleError, NotFound, RideError
from ..ride.session import RideService
from ..security.auth import PUBLIC_PATHS, TOKEN_HEADER, Guard
from ..workouts.importers import MAX_BYTES, import_workout
from ..workouts.library import builtin_workouts
from ..workouts.model import assumed_ftp, flatten, present
from ..world.routes import list_routes, load_route, regions
from . import schemas
from .hub import Hub

log = logging.getLogger(__name__)

PHYSICS_HZ = 30
HUD_HZ = 8
SYNC_EVERY_SECONDS = 300

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
    "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
)


class Services:
    def __init__(self, config: Config, garmin: GarminService | None = None) -> None:
        self.config = config
        config.data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.database = Database(config.database_path)
        set_language(self.database.setting("language", DEFAULT_LANGUAGE))
        self.hub = Hub()
        self.devices = DeviceManager(self.database, config.simulate)
        self.ride = RideService(config, self.database, self.devices, self.hub.publish)
        self.garmin = garmin or GarminService(self.database)
        self.guard = Guard(config)
        self.background: set[asyncio.Task] = set()
        self.ride.on_completed = self._completed

    def spawn(self, work: Awaitable) -> asyncio.Task:
        task = asyncio.ensure_future(work)
        self.background.add(task)
        task.add_done_callback(self._finished)
        return task

    def _finished(self, task: asyncio.Task) -> None:
        self.background.discard(task)
        if not task.cancelled() and task.exception():
            log.error("background task failed", exc_info=task.exception())

    def _completed(self, activity: dict) -> None:
        if self.garmin.queue_completed(activity):
            with contextlib.suppress(RuntimeError):
                asyncio.get_running_loop()
                self.spawn(self._sync())

    async def _sync(self) -> None:
        try:
            await self.garmin.sync()
        except GarminError as exc:
            self.hub.publish({"type": "warning", "timestamp": time.time(), "message": exc.message})

    async def control_loop(self) -> None:
        previous = time.monotonic()
        next_hud = previous
        trainer_task: asyncio.Task | None = None
        while True:
            await asyncio.sleep(1 / PHYSICS_HZ)
            now = time.monotonic()
            try:
                self.ride.tick(now - previous, self.hub.count)
                if trainer_task is None or trainer_task.done():
                    trainer_task = self.spawn(self.ride.control_trainer())
                if now >= next_hud:
                    next_hud = now + 1 / HUD_HZ
                    if self.hub.count:
                        self.hub.publish(self.ride.telemetry())
            except Exception:
                log.exception("control loop error")
                self.hub.publish({"type": "error", "timestamp": time.time(), "message": tr("Internal error in the ride simulation.")})
                await asyncio.sleep(1)
            previous = now

    async def sync_loop(self) -> None:
        while True:
            await self._sync()
            await asyncio.sleep(SYNC_EVERY_SECONDS)

    async def shutdown(self) -> None:
        for task in list(self.background):
            task.cancel()
        await asyncio.gather(*self.background, return_exceptions=True)
        if self.ride.state == "running":
            self.ride.pause("shutdown")
        await self.ride.make_trainer_safe()
        self.ride.mark_interrupted()
        await self.devices.close()
        self.database.close()


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def create_app(config: Config, services: Services | None = None, background: bool = True) -> FastAPI:
    state = services or Services(config)
    db, devices, ride, garmin, guard = state.database, state.devices, state.ride, state.garmin, state.guard
    progress = ride.progress

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if background:
            garmin.recover_stuck()
            state.spawn(state.control_loop())
            state.spawn(state.sync_loop())
            state.spawn(devices.auto_connect())
        try:
            yield
        finally:
            await state.shutdown()

    app = FastAPI(title="leocycle", version=__version__, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.services = state

    @app.middleware("http")
    async def protect(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        if not guard.host_allowed(request.headers.get("host")):
            return _error(403, "forbidden_host", tr("Host not allowed."))
        path = request.url.path
        if path.startswith("/api"):
            if not guard.origin_allowed(request.headers.get("origin"), request.headers.get("sec-fetch-site")):
                return _error(403, "forbidden_origin", tr("Origin not allowed."))
            if path not in PUBLIC_PATHS and not guard.token_valid(request.headers.get(TOKEN_HEADER)):
                return _error(401, "unauthorized", tr("Session token missing or invalid."))
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        if path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(LeocycleError)
    async def handle(request: Request, exc: LeocycleError) -> JSONResponse:
        return _error(exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        fields = ", ".join(".".join(str(p) for p in e["loc"][1:]) or "body" for e in exc.errors())
        return _error(422, "invalid_input", tr("Invalid input: {fields}", fields=fields))

    @app.get("/api/health")
    async def health() -> dict:
        return {"app": "leocycle", "status": "ok", "version": __version__}

    @app.get("/api/session")
    async def session() -> dict:
        return {"token": guard.token, "simulate": config.simulate}

    @app.get("/api/language")
    async def get_language() -> dict:
        return {"language": language()}

    @app.put("/api/language")
    async def put_language(body: schemas.Language) -> dict:
        db.set_setting("language", body.language)
        set_language(body.language)
        return {"language": language()}

    @app.get("/api/profile")
    async def get_profile() -> dict:
        profile = db.profile()
        workout_ftp = (profile.get("ftp_watts") or assumed_ftp(profile["weight_kg"])) if profile else None
        return {"profile": profile, "workout_ftp_watts": workout_ftp, "ftp_history": db.ftp_history()}

    @app.put("/api/profile")
    async def put_profile(profile: schemas.Profile) -> dict:
        previous = db.profile()
        saved = db.save_profile(profile.model_dump())
        before = previous.get("ftp_watts") if previous else None
        if saved["ftp_watts"] is not None and saved["ftp_watts"] != before:
            db.add_ftp_change(saved["ftp_watts"], before, None)
        if saved["gamification"]:
            progress.sync()
        return {"profile": saved, "ftp_history": db.ftp_history()}

    @app.put("/api/profile/camera")
    async def put_camera(body: schemas.Camera) -> dict:
        profile = db.profile()
        if profile:
            data = {k: v for k, v in profile.items() if k not in ("created_at", "updated_at")}
            db.save_profile({**data, **body.model_dump()})
        return {"profile": db.profile()}

    @app.get("/api/devices")
    async def known_devices() -> dict:
        return {"devices": db.devices()}

    @app.post("/api/devices/scan")
    async def scan(body: schemas.Scan) -> dict:
        return {"devices": [vars(d) for d in await devices.scan(body.seconds)]}

    @app.post("/api/devices/connect")
    async def connect(body: schemas.Connect) -> dict:
        await devices.connect(body.device_id, DeviceKind(body.kind))
        return devices.status()

    @app.post("/api/devices/disconnect")
    async def disconnect(body: schemas.Disconnect) -> dict:
        adapter = devices.adapters.get(DeviceKind(body.kind))
        device = adapter.device if adapter else None
        await devices.disconnect(DeviceKind(body.kind))
        if body.forget and device:
            db.forget_device(device.id)
        return devices.status()

    @app.delete("/api/devices/{device_id}")
    async def forget(device_id: str) -> dict:
        db.forget_device(device_id)
        return {"devices": db.devices()}

    @app.get("/api/devices/status")
    async def device_status() -> dict:
        return devices.status()

    def find_workout(workout_id: str) -> dict:
        found = next((w for w in builtin_workouts() if w["id"] == workout_id), None) or db.workout(workout_id)
        if not found:
            raise NotFound(tr("Workout not found."))
        return found

    @app.get("/api/workouts")
    async def workouts() -> dict:
        return {"workouts": [present(w) for w in [*db.workouts(), *builtin_workouts()]]}

    @app.post("/api/workouts")
    async def create_workout(body: schemas.WorkoutIn) -> dict:
        flatten(body.steps)
        return present(db.save_workout(body.name, body.description, "editor", body.steps))

    @app.put("/api/workouts/{workout_id}")
    async def update_workout(workout_id: str, body: schemas.WorkoutIn) -> dict:
        existing = db.workout(workout_id)
        if not existing:
            raise NotFound(tr("Only your own workouts can be edited."))
        flatten(body.steps)
        return present(db.save_workout(body.name, body.description, existing["source_format"], body.steps, workout_id))

    @app.delete("/api/workouts/{workout_id}")
    async def delete_workout(workout_id: str) -> dict:
        if not db.delete_workout(workout_id):
            raise NotFound(tr("Only your own workouts can be deleted."))
        return {"deleted": workout_id}

    @app.post("/api/workouts/import")
    async def upload_workout(file: UploadFile) -> dict:
        data = await file.read(MAX_BYTES + 1)
        if not file.filename:
            raise InvalidWorkout(tr("File name missing."))
        imported = import_workout(data, file.filename)
        return present(db.save_workout(imported.name[:120], imported.description[:2000], imported.source_format, imported.steps))

    @app.get("/api/routes")
    async def routes() -> dict:
        return {"regions": regions(), "routes": list_routes()}

    @app.get("/api/routes/{route_id}")
    async def route(route_id: str) -> dict:
        detail = load_route(route_id).detail()
        if progress.enabled():
            progress.sync()
            detail["climbs"] = progress.climbs(route_id)
        return detail

    @app.get("/api/routes/{route_id}/scenery")
    async def route_scenery(route_id: str) -> dict:
        scenery = load_route(route_id).scenery
        if scenery is None:
            raise NotFound(tr("This route has no map scenery."))
        return {**scenery, "theme": load_route(route_id).spec.region}

    @app.get("/api/ride")
    async def ride_state() -> dict:
        return ride.telemetry()

    @app.post("/api/ride/start")
    async def start(body: schemas.StartRide) -> dict:
        workout = find_workout(body.workout_id) if body.workout_id else None
        ride.start(body.route_id, body.start_m, workout, body.erg)
        return ride.snapshot()

    @app.post("/api/ride/pause")
    async def pause() -> dict:
        ride.pause("user")
        await ride.make_trainer_safe()
        return ride.snapshot()

    @app.post("/api/ride/resume")
    async def resume() -> dict:
        ride.resume()
        return ride.snapshot()

    @app.post("/api/ride/finish")
    async def finish() -> dict:
        activity = ride.finish()
        await ride.make_trainer_safe()
        return activity

    @app.post("/api/ride/discard")
    async def discard() -> dict:
        ride.discard()
        await ride.make_trainer_safe()
        return ride.snapshot()

    @app.get("/api/recovery")
    async def recovery() -> dict:
        return {"activities": ride.interrupted()}

    @app.post("/api/recovery/{activity_id}")
    async def recover(activity_id: str, body: schemas.Recover) -> dict:
        return {"activity": ride.recover(activity_id, body.action), "ride": ride.snapshot()}

    @app.get("/api/dashboard")
    async def dashboard() -> dict:
        done = [a for a in db.activities() if a["status"] in ("completed", "incomplete")]
        heart = [(a["average_heart_rate"], a["duration_seconds"]) for a in done if a["average_heart_rate"]]
        power = [(a["average_power"], a["duration_seconds"]) for a in done if a["average_power"] is not None]

        def weighted(pairs: list[tuple[float, float]]) -> float | None:
            total = sum(w for _, w in pairs)
            return sum(v * w for v, w in pairs) / total if total else None

        gamification = {}
        if progress.enabled():
            progress.sync()
            gamification = {"progress": progress.summary()}
        return {
            **gamification,
            "count": len(done),
            "duration_seconds": sum(a["duration_seconds"] for a in done),
            "distance_meters": sum(a["distance_meters"] for a in done),
            "average_power": weighted(power),
            "average_heart_rate": weighted(heart),
            "recent": done[:5],
            "recent_workouts": db.setting("recent_workouts", []),
            "devices": devices.status(),
        }

    def activity_or_404(activity_id: str) -> dict:
        activity = db.activity(activity_id)
        if not activity:
            raise NotFound(tr("Activity not found."))
        return activity

    @app.get("/api/activities")
    async def activities() -> dict:
        return {"activities": db.activities()}

    @app.get("/api/activities/{activity_id}")
    async def activity(activity_id: str) -> dict:
        found = ride.with_ftp_estimate(activity_or_404(activity_id))
        records = db.records(activity_id)
        stride = max(len(records) // 600, 1)
        return {"activity": found, "records": records[::stride], "events": db.events(activity_id)}

    @app.post("/api/activities/{activity_id}/ftp-estimate/accept")
    async def accept_ftp(activity_id: str) -> dict:
        found = ride.with_ftp_estimate(activity_or_404(activity_id))
        estimate = found.get("ftp_estimate")
        if not estimate or estimate["watts"] is None:
            raise RideError(tr("This ride gives no FTP estimate."))
        profile = db.profile()
        if not profile:
            raise RideError(tr("Please save your body weight and bike weight in the settings first."))
        previous = profile.get("ftp_watts")
        data = {k: v for k, v in profile.items() if k not in ("created_at", "updated_at")}
        saved = db.save_profile({**data, "ftp_watts": estimate["watts"]})
        if previous != estimate["watts"]:
            db.add_ftp_change(estimate["watts"], previous, activity_id)
        return {"profile": saved, "previous_ftp_watts": previous, "ftp_history": db.ftp_history()}

    @app.post("/api/activities/{activity_id}/export")
    async def export(activity_id: str) -> dict:
        return ride.export_fit(activity_id)

    @app.get("/api/activities/{activity_id}/fit")
    async def download(activity_id: str) -> FileResponse:
        path = activity_or_404(activity_id).get("fit_file_path")
        if not path:
            raise NotFound(tr("No FIT file generated yet."))
        file = config.fit_dir / path.rsplit("/", 1)[-1]
        if not file.is_file():
            raise NotFound(tr("The FIT file is missing on disk. Please generate it again."))
        return FileResponse(file, media_type="application/vnd.ant.fit", filename=file.name)

    @app.delete("/api/activities/{activity_id}")
    async def delete_activity(activity_id: str, confirm: bool = False) -> dict:
        if not confirm:
            raise RideError(tr("Deleting has to be confirmed explicitly (confirm=true)."))
        ride.delete_activity(activity_id)
        return {"deleted": activity_id}

    @app.get("/api/garmin/status")
    async def garmin_status() -> dict:
        return garmin.status()

    @app.post("/api/garmin/connect")
    async def garmin_connect(body: schemas.GarminLogin) -> dict:
        return await garmin.connect(body.email, body.password)

    @app.post("/api/garmin/mfa")
    async def garmin_mfa(body: schemas.GarminCode) -> dict:
        return await garmin.submit_mfa(body.code)

    @app.post("/api/garmin/settings")
    async def garmin_settings(body: schemas.GarminSettings) -> dict:
        return garmin.set_auto_upload(body.auto_upload)

    @app.post("/api/garmin/queue")
    async def garmin_queue_missing() -> dict:
        garmin.queue_missing(db.activities())
        return await garmin.sync(force=True)

    @app.post("/api/garmin/queue/{activity_id}")
    async def garmin_queue(activity_id: str) -> dict:
        garmin.queue(activity_or_404(activity_id))
        return await garmin.sync(force=True)

    @app.post("/api/garmin/sync")
    async def garmin_sync() -> dict:
        return await garmin.sync(force=True)

    @app.post("/api/garmin/disable")
    async def garmin_disable() -> dict:
        return garmin.disable()

    def require_simulation() -> None:
        if not config.simulate:
            raise DeviceError(tr("Only available in simulation mode."))

    @app.post("/api/sim/rider")
    async def sim_rider(body: schemas.SimRider) -> dict:
        require_simulation()
        devices.rider.base_power = body.power
        return {"power": body.power}

    @app.post("/api/sim/drop")
    async def sim_drop(body: schemas.SimDrop) -> dict:
        require_simulation()
        adapter = devices.adapters.get(DeviceKind(body.kind))
        if isinstance(adapter, sim.SimulatedAdapter):
            adapter.drop()
        return devices.status()

    @app.websocket("/api/ws")
    async def telemetry(socket: WebSocket) -> None:
        if not guard.host_allowed(socket.headers.get("host")) or not guard.origin_allowed(socket.headers.get("origin")):
            await socket.close(code=4403)
            return
        await socket.accept()
        try:
            hello = await asyncio.wait_for(socket.receive_json(), 5)
        except (TimeoutError, ValueError, KeyError, WebSocketDisconnect):
            hello = None
        if not isinstance(hello, dict) or not guard.token_valid(str(hello.get("token", ""))):
            with contextlib.suppress(RuntimeError):
                await socket.close(code=4401)
            return
        queue = state.hub.subscribe()

        async def send() -> None:
            await socket.send_json({"type": "device_status", "timestamp": time.time(), "devices": devices.status()})
            await socket.send_json({"type": "activity_state", "timestamp": time.time(), **ride.snapshot()})
            while True:
                await socket.send_json(await queue.get())

        async def receive() -> None:
            while True:
                await socket.receive_text()

        tasks = [asyncio.create_task(send()), asyncio.create_task(receive())]
        for task in tasks:
            task.add_done_callback(lambda done: done.cancelled() or done.exception())
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            state.hub.unsubscribe(queue)
            for task in tasks:
                task.cancel()

    @app.get("/{path:path}")
    async def frontend(path: str) -> Response:
        root = config.web_dir.resolve()
        target = (root / path).resolve()
        if path.startswith("api") or not root.is_dir():
            return _error(404, "not_found", tr("Not found. Build the frontend with `npm run build`."))
        if not target.is_relative_to(root) or not target.is_file():
            target = root / "index.html"
        cache = "public, max-age=31536000, immutable" if "assets" in target.parts else "no-cache"
        return FileResponse(target, headers={"Cache-Control": cache})

    return app
