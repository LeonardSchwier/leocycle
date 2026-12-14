from __future__ import annotations

from dataclasses import dataclass

from ..database.db import Database
from ..i18n import tr
from ..world.routes import Route, load_route
from .rules import (
    ACHIEVEMENTS,
    CLIMBS,
    MIN_RIDE_METERS,
    XP_PER_CLIMBED_METRE,
    XP_PER_KILOMETRE,
    XP_PER_WORKOUT,
    RideFacts,
    TracePoint,
    best_climbs,
    climb_times,
    evaluate,
    level_for,
    resolve,
)

COUNTED_STATUSES = ("completed", "incomplete")


@dataclass(frozen=True)
class State:
    xp: int
    level: int
    earned: dict[str, RideFacts]
    bests: dict[str, tuple[float, RideFacts]]


def trace_of(records: list[dict]) -> list[TracePoint]:
    return [
        (r["elapsed"], r["virtual_distance"], (r.get("data_quality") or {}).get("power") == "ok")
        for r in records
    ]


def format_time(seconds: float) -> str:
    whole = round(seconds)
    hours, rest = divmod(whole, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


def counts(activity: dict) -> bool:
    return (
        activity["status"] in COUNTED_STATUSES
        and not activity.get("simulated", True)
        and activity["distance_meters"] >= MIN_RIDE_METERS
    )


def _completed(route: Route, activity: dict) -> bool:
    if route.spec.one_way and activity["route_start_m"] > 0.01:
        return False
    return activity["distance_meters"] >= route.spec.length_m - 0.01


def facts_for(activity: dict, trace: list[TracePoint]) -> RideFacts:
    route = load_route(activity["route_id"])
    started = activity["started_at"]
    return RideFacts(
        activity_id=activity["id"],
        ended_at=activity.get("ended_at") or started + activity["duration_seconds"],
        distance_m=activity["distance_meters"],
        ascent_m=activity["elevation_gain_meters"],
        seconds=activity["duration_seconds"],
        route_id=route.spec.id,
        route_completed=_completed(route, activity),
        workout_completed=bool(activity.get("workout_completed")),
        climbs=climb_times(trace, activity["route_start_m"], route.spec.id, route.spec.length_m),
    )


class Progress:
    def __init__(self, database: Database) -> None:
        self.database = database

    def enabled(self) -> bool:
        profile = self.database.profile()
        return bool(profile and profile.get("gamification"))

    def sync(self) -> None:
        known = {row["activity_id"] for row in self.database.progress_rides()}
        for activity in self.database.activities():
            if activity["id"] in known or not counts(activity):
                continue
            facts = facts_for(activity, trace_of(self.database.records(activity["id"])))
            self.database.add_progress_ride({**facts.__dict__})

    def _rides(self) -> list[RideFacts]:
        return [RideFacts(**row) for row in self.database.progress_rides()]

    def state(self, extra: RideFacts | None = None) -> State:
        rides = self._rides()
        if extra is not None:
            rides.append(extra)
        xp = sum(r.xp for r in rides)
        return State(xp, level_for(xp).level, evaluate(rides), best_climbs(rides))

    @staticmethod
    def _changes(before: State, after: State) -> list[tuple[str, str]]:
        changes: list[tuple[str, str]] = []
        if after.level > before.level:
            changes.append((f"level:{after.level}", tr("Level {level} reached.", level=after.level)))
        for achievement in ACHIEVEMENTS:
            if achievement.id in after.earned and achievement.id not in before.earned:
                changes.append((f"achievement:{achievement.id}", tr("Achievement earned: {name}", name=tr(achievement.name))))
        for climb in CLIMBS:
            if climb.id in after.bests and (climb.id not in before.bests or after.bests[climb.id][0] < before.bests[climb.id][0]):
                text = tr("New personal best on {segment}: {time}", segment=tr(climb.name), time=format_time(after.bests[climb.id][0]))
                changes.append((f"best:{climb.id}", text))
        return changes

    @staticmethod
    def _unannounced(changes: list[tuple[str, str]], announced: set[str]) -> list[str]:
        fresh = [(key, text) for key, text in changes if key not in announced]
        announced.update(key for key, _ in fresh)
        return [text for _, text in fresh]

    def live(self, facts: RideFacts, announced: set[str]) -> list[str]:
        return self._unannounced(self._changes(self.state(), self.state(facts)), announced)

    def record(self, announced: set[str]) -> list[str]:
        before = self.state()
        self.sync()
        return self._unannounced(self._changes(before, self.state()), announced)

    def climbs(self, route_id: str | None = None) -> list[dict]:
        bests = best_climbs(self._rides())
        return [
            {
                "id": climb.id,
                "route_id": climb.route_id,
                "name": tr(climb.name),
                "start_m": resolve(climb)[0],
                "end_m": resolve(climb)[1],
                "best_seconds": bests[climb.id][0] if climb.id in bests else None,
                "achieved_at": bests[climb.id][1].ended_at if climb.id in bests else None,
            }
            for climb in CLIMBS
            if route_id in (None, climb.route_id)
        ]

    def summary(self) -> dict:
        state = self.state()
        level = level_for(state.xp)
        return {
            "xp": state.xp,
            "level": level.level,
            "level_xp": level.into_xp,
            "level_span": level.span_xp,
            "rides": len(self._rides()),
            "rules": {
                "xp_per_km": XP_PER_KILOMETRE,
                "xp_per_climbed_metre": XP_PER_CLIMBED_METRE,
                "xp_per_workout": XP_PER_WORKOUT,
                "min_ride_m": MIN_RIDE_METERS,
            },
            "achievements": [
                {
                    "id": a.id,
                    "name": tr(a.name),
                    "description": tr(a.description),
                    "earned_at": state.earned[a.id].ended_at if a.id in state.earned else None,
                }
                for a in ACHIEVEMENTS
            ],
            "climbs": self.climbs(),
        }
