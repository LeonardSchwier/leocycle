from __future__ import annotations

import bisect
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from functools import cache

from ..i18n import N_
from ..world.routes import REAL, load_route

MIN_RIDE_METERS = 500.0
XP_PER_KILOMETRE = 10.0
XP_PER_CLIMBED_METRE = 0.5
XP_PER_WORKOUT = 50
BASE_LEVEL_XP = 100
LEVEL_STEP_XP = 50

TracePoint = tuple[float, float, bool]


@dataclass(frozen=True)
class Climb:
    id: str
    route_id: str
    name: str
    window_from: float
    window_to: float


CLIMBS = (
    Climb("sa-calobra-main", "sa-calobra", N_("Sa Calobra main climb"), 0.0, 0.55),
    Climb("esporles-ridge", "esporles", N_("Esporles ridge climb"), 0.41, 0.67),
    Climb("genova-ramp", "genova", N_("Génova ramp"), 0.64, 0.72),
)


@cache
def resolve(climb: Climb) -> tuple[float, float]:
    route = load_route(climb.route_id)
    last = len(route.y) - 1
    first = min(int(climb.window_from * route.spec.length_m / route.spacing), last)
    until = min(int(climb.window_to * route.spec.length_m / route.spacing), last)
    low = min(range(first, until + 1), key=route.y.__getitem__)
    high = max(range(low, until + 1), key=route.y.__getitem__)
    return low * route.spacing, high * route.spacing


@dataclass(frozen=True)
class RideFacts:
    activity_id: str
    ended_at: float
    distance_m: float
    ascent_m: float
    seconds: float
    route_id: str
    route_completed: bool
    workout_completed: bool
    climbs: dict[str, float] = field(default_factory=dict)

    @property
    def xp(self) -> int:
        points = self.distance_m / 1000 * XP_PER_KILOMETRE + self.ascent_m * XP_PER_CLIMBED_METRE
        return round(points) + (XP_PER_WORKOUT if self.workout_completed else 0)


@dataclass(frozen=True)
class Totals:
    rides: int = 0
    distance_m: float = 0.0
    ascent_m: float = 0.0
    xp: int = 0
    workouts: int = 0
    routes: frozenset[str] = frozenset()

    def add(self, ride: RideFacts) -> Totals:
        return Totals(
            self.rides + 1,
            self.distance_m + ride.distance_m,
            self.ascent_m + ride.ascent_m,
            self.xp + ride.xp,
            self.workouts + int(ride.workout_completed),
            self.routes | ({ride.route_id} if ride.route_completed else frozenset()),
        )


@dataclass(frozen=True)
class Level:
    level: int
    into_xp: int
    span_xp: int


def level_start(level: int) -> int:
    return BASE_LEVEL_XP * (level - 1) + LEVEL_STEP_XP // 2 * (level - 1) * (level - 2)


def level_for(xp: int) -> Level:
    level = 1
    while level_start(level + 1) <= xp:
        level += 1
    return Level(level, xp - level_start(level), level_start(level + 1) - level_start(level))


@dataclass(frozen=True)
class Achievement:
    id: str
    name: str
    description: str
    test: Callable[[Totals, RideFacts], bool]


REAL_ROUTE_IDS = frozenset(spec.id for spec in REAL)

ACHIEVEMENTS = (
    Achievement("first_ride", N_("First ride"), N_("Finish your first ride."), lambda totals, ride: totals.rides >= 1),
    Achievement("distance_100", N_("100 km in total"), N_("Ride 100 km in total."), lambda totals, ride: totals.distance_m >= 100_000),
    Achievement("distance_500", N_("500 km in total"), N_("Ride 500 km in total."), lambda totals, ride: totals.distance_m >= 500_000),
    Achievement("climb_1000", N_("1000 m in one ride"), N_("Climb 1000 m in a single ride."), lambda totals, ride: ride.ascent_m >= 1000),
    Achievement("hour_ride", N_("One hour"), N_("Ride for at least one hour in a single ride."), lambda totals, ride: ride.seconds >= 3600),
    Achievement("workout_done", N_("Workout finished"), N_("Complete every step of a workout."), lambda totals, ride: totals.workouts >= 1),
    Achievement("all_routes", N_("Every real route"), N_("Ride every real route once, from its start to its finish."), lambda totals, ride: REAL_ROUTE_IDS <= totals.routes),
    Achievement("level_5", N_("Level 5"), N_("Reach level 5."), lambda totals, ride: level_for(totals.xp).level >= 5),
)


def _chronological(rides: Sequence[RideFacts]) -> list[RideFacts]:
    return sorted(rides, key=lambda r: (r.ended_at, r.activity_id))


def evaluate(rides: Sequence[RideFacts]) -> dict[str, RideFacts]:
    totals = Totals()
    earned: dict[str, RideFacts] = {}
    for ride in _chronological(rides):
        totals = totals.add(ride)
        for achievement in ACHIEVEMENTS:
            if achievement.id not in earned and achievement.test(totals, ride):
                earned[achievement.id] = ride
    return earned


def best_climbs(rides: Sequence[RideFacts]) -> dict[str, tuple[float, RideFacts]]:
    best: dict[str, tuple[float, RideFacts]] = {}
    for ride in _chronological(rides):
        for climb_id, seconds in ride.climbs.items():
            if climb_id not in best or seconds < best[climb_id][0]:
                best[climb_id] = (seconds, ride)
    return best


def _time_at(positions: list[float], times: list[float], position: float) -> float:
    i = bisect.bisect_left(positions, position)
    if i == 0:
        return times[0]
    span = positions[i] - positions[i - 1]
    fraction = (position - positions[i - 1]) / span if span else 1.0
    return times[i - 1] + (times[i] - times[i - 1]) * fraction


def climb_times(trace: Sequence[TracePoint], start_m: float, route_id: str, length_m: float) -> dict[str, float]:
    if not trace or length_m <= 0:
        return {}
    points = [(0.0, 0.0, True), *trace]
    times = [p[0] for p in points]
    positions = [start_m + p[1] for p in points]
    laps = int(positions[-1] // length_m) + 1
    found: dict[str, float] = {}
    for climb in CLIMBS:
        if climb.route_id != route_id:
            continue
        start_m, end_m = resolve(climb)
        for lap in range(laps):
            begin, end = start_m + lap * length_m, end_m + lap * length_m
            if positions[0] > begin or positions[-1] < end:
                continue
            first = bisect.bisect_right(positions, begin)
            last = bisect.bisect_left(positions, end)
            if not all(points[i][2] for i in range(first, min(last + 1, len(points)))):
                continue
            seconds = _time_at(positions, times, end) - _time_at(positions, times, begin)
            if 0 < seconds < found.get(climb.id, float("inf")):
                found[climb.id] = round(seconds, 1)
    return found
