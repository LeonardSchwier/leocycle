from __future__ import annotations

import bisect
import gzip
import json
import math
import random
import re
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

from ..i18n import N_, tr
from ..models import NotFound

SPACING_M = 5.0
GRADE_WINDOW_M = 40.0
DATA = Path(__file__).parent / "data"


@dataclass(frozen=True)
class RouteSpec:
    id: str
    name: str
    region: str
    description: str
    length_m: float
    harmonics: tuple[tuple[int, float, float], ...]
    elevation: tuple[tuple[float, float], ...]
    biomes: tuple[tuple[float, str], ...]
    seed: int
    start_points: tuple[tuple[str, float], ...] = ((N_("Village square"), 0.0),)
    name_values: tuple[tuple[str, int], ...] = ()
    real: bool = False
    out_and_back: bool = False
    one_way: bool = False

    def title(self) -> str:
        return tr(self.name, **dict(self.name_values))


HANDBUILT = (
    RouteSpec(
        id="talrunde",
        name=N_("Valley Loop"),
        region="landtal",
        description=N_("A flat loop through fields and meadows."),
        length_m=8000,
        harmonics=((2, 0.14, 0.3), (3, 0.07, 2.1), (5, 0.025, 4.0)),
        elevation=((0.0, 120), (0.2, 126), (0.35, 122), (0.55, 135), (0.7, 121), (0.85, 118), (1.0, 120)),
        biomes=((0.0, "village"), (0.08, "field"), (0.45, "meadow"), (0.65, "forest"), (0.8, "field")),
        seed=11,
        start_points=((N_("Village square"), 0.0), (N_("Forest edge"), 0.62)),
    ),
    RouteSpec(
        id="waldhuegel",
        name=N_("Forest Hills"),
        region="landtal",
        description=N_("A rolling forest loop with short, sharp ramps."),
        length_m=12000,
        harmonics=((2, 0.10, 1.2), (3, 0.11, 0.4), (4, 0.05, 3.3), (6, 0.02, 1.0)),
        elevation=(
            (0.0, 130), (0.1, 138), (0.2, 205), (0.28, 170), (0.38, 232), (0.47, 180),
            (0.6, 188), (0.72, 262), (0.84, 160), (0.93, 142), (1.0, 130),
        ),
        biomes=((0.0, "village"), (0.07, "meadow"), (0.15, "forest"), (0.55, "field"), (0.66, "forest"), (0.9, "meadow")),
        seed=23,
    ),
    RouteSpec(
        id="panoramapass",
        name=N_("Panorama Pass"),
        region="landtal",
        description=N_("One long climb, a view at the top, a fast descent."),
        length_m=16000,
        harmonics=((2, 0.16, 5.0), (3, 0.05, 0.9), (7, 0.022, 2.4)),
        elevation=(
            (0.0, 140), (0.12, 148), (0.22, 215), (0.34, 320), (0.44, 395), (0.52, 505),
            (0.58, 520), (0.68, 410), (0.8, 235), (0.9, 150), (1.0, 140),
        ),
        biomes=((0.0, "village"), (0.06, "field"), (0.2, "forest"), (0.45, "meadow"), (0.72, "forest"), (0.9, "field")),
        seed=37,
        start_points=((N_("Village square"), 0.0), (N_("Foot of the pass"), 0.12)),
    ),
    RouteSpec(
        id="kuestenstrasse",
        name=N_("Coast Road"),
        region="coast",
        description=N_("Nearly flat along the sea, with beaches and a harbour village."),
        length_m=10000,
        harmonics=((2, 0.18, 2.4), (3, 0.05, 0.2), (5, 0.03, 1.7)),
        elevation=((0.0, 104), (0.18, 101), (0.3, 112), (0.45, 103), (0.62, 100), (0.78, 109), (0.9, 102), (1.0, 104)),
        biomes=((0.0, "village"), (0.07, "coast"), (0.5, "meadow"), (0.66, "coast")),
        seed=41,
        start_points=((N_("Harbour"), 0.0), (N_("Beach"), 0.2)),
    ),
    RouteSpec(
        id="gletscherrunde",
        name=N_("Glacier Loop"),
        region="highlands",
        description=N_("Up above the tree line to the rocks and snow fields."),
        length_m=14000,
        harmonics=((2, 0.12, 0.9), (3, 0.09, 3.9), (4, 0.04, 0.5)),
        elevation=(
            (0.0, 600), (0.1, 615), (0.24, 700), (0.36, 815), (0.46, 880),
            (0.56, 850), (0.64, 890), (0.78, 735), (0.9, 622), (1.0, 600),
        ),
        biomes=((0.0, "village"), (0.08, "forest"), (0.28, "alpine"), (0.72, "forest"), (0.92, "meadow")),
        seed=53,
    ),
)

REGIONS = (
    {"id": "mallorca", "name": N_("Mallorca"), "description": N_("Real roads and terrain from Palma to the Serra de Tramuntana.")},
    {"id": "berlin", "name": N_("Berlin"), "description": N_("Real streets in the centre of the city.")},
    {"id": "brandenburg", "name": N_("Brandenburg"), "description": N_("Flat roads between lakes, forests and the river Spree.")},
    {"id": "bavaria", "name": N_("Bavaria"), "description": N_("From the city to the lakes south of Munich.")},
    {"id": "franconia", "name": N_("Franconia"), "description": N_("Rolling farmland, villages and the Main-Danube canal in Middle Franconia.")},
    {"id": "hamburg", "name": N_("Hamburg"), "description": N_("From the port city along the Elbe into the Schleswig-Holstein countryside.")},
    {"id": "tyrol", "name": N_("Tyrol"), "description": N_("Valleys and passes from the Inn valley over the Brenner to the Eisack valley.")},
    {"id": "garda", "name": N_("Lake Garda"), "description": N_("From the Adige valley through the Sarca valley to the northern shore of the lake.")},
    {"id": "landtal", "name": N_("Country Valley"), "description": N_("Rural region with forests, fields and hills.")},
    {"id": "coast", "name": N_("Coast"), "description": N_("Sea, beaches and gentle roads.")},
    {"id": "highlands", "name": N_("Highlands"), "description": N_("Long climbs above the tree line.")},
)

GENERATED_ID = re.compile(r"^gen-(\d{1,9})-(\d{1,2})-([012])$")
HILL_METRES = (12.0, 55.0, 140.0)
MAX_PROCEDURAL_GRADE = 0.09


def generated_spec(seed: int, kilometres: int, hilliness: int) -> RouteSpec:
    if not 3 <= kilometres <= 60 or hilliness not in (0, 1, 2):
        raise NotFound(tr("Generated routes: 3-60 km, profile 0-2."))
    rng = random.Random(seed * 1009 + kilometres * 31 + hilliness)
    harmonics = tuple(
        (k, rng.uniform(0.02, 0.2 / k), rng.uniform(0, math.tau)) for k in (2, 3, 4, 6)
    )
    length = kilometres * 1000.0
    count = max(4, min(kilometres, 24))
    points = [(0.0, 150.0)]
    for i in range(1, count):
        previous_fraction, previous = points[-1]
        fraction = i / count
        reach = (fraction - previous_fraction) * length * MAX_PROCEDURAL_GRADE / 1.5
        back = (1.0 - fraction) * length * MAX_PROCEDURAL_GRADE / 1.5
        wanted = 150.0 + rng.uniform(-0.3, 1.0) * HILL_METRES[hilliness]
        height = min(max(wanted, previous - reach, 150.0 - back), previous + reach, 150.0 + back)
        points.append((fraction, round(height, 1)))
    points.append((1.0, 150.0))
    kinds = ("field", "meadow", "forest")
    biomes = [(0.0, "village")]
    position = 0.06
    while position < 1.0:
        biomes.append((round(position, 3), rng.choice(kinds)))
        position += rng.uniform(0.1, 0.25)
    return RouteSpec(
        id=f"gen-{seed}-{kilometres}-{hilliness}",
        name=N_("Random loop {seed} ({km} km)"),
        name_values=(("seed", seed), ("km", kilometres)),
        region="landtal",
        description=N_("Generated reproducibly from seed, length and profile."),
        length_m=length,
        harmonics=harmonics,
        elevation=tuple(points),
        biomes=tuple(biomes),
        seed=seed,
    )


def _real(
    route_id: str, name: str, region: str, description: str, seed: int, out_and_back: bool, start_points: tuple, one_way: bool = False
) -> RouteSpec:
    return RouteSpec(
        id=route_id, name=name, region=region, description=description, length_m=0, harmonics=(), elevation=(),
        biomes=((0.0, "meadow"),), seed=seed, start_points=start_points, real=True, out_and_back=out_and_back, one_way=one_way,
    )


REAL = (
    _real(
        "sa-calobra", N_("Sa Calobra"), "mallorca", N_("The climb from the sea to the Coll dels Reis on Mallorca, and back down."),
        61, True, ((N_("Port de Sa Calobra"), 0.0), (N_("Coll dels Reis"), 0.5)),
    ),
    _real("esporles", N_("Esporles Loop"), "mallorca", N_("From Establiments across the flat plain, through Esporles and over the ridge by Puigpunyent."), 62, False, ((N_("Establiments"), 0.0), (N_("Esporles"), 0.41))),
    _real("genova", N_("Génova Loop"), "mallorca", N_("From Génova above Palma past Son Vida and along the bay."), 63, False, (("Génova", 0.0),)),
    _real("berlin-mitte", N_("Berlin Mitte"), "berlin", N_("Through the Brandenburg Gate, past the Tiergarten and the Victory Column."), 64, False, ((N_("Victory Column"), 0.0),)),
    _real("erkner", N_("Erkner Middle Distance"), "brandenburg", N_("The flat lap of a middle-distance triathlon bike course along the Spree. Two laps make 90 km."), 65, False, (("Erkner", 0.0),)),
    _real(
        "kesselberg", N_("Kesselberg Loop"), "bavaria",
        N_("From Kochel up the Kesselberg hairpins, along Lake Walchensee and through the Jachenau, back over Lenggries and Bad Tölz."),
        67, False, (("Kochel", 0.0), (N_("Kesselberg"), 0.058), (N_("Lake Walchensee"), 0.14)),
    ),
    _real("roth", N_("Roth Long Distance"), "franconia", N_("One lap of the long-distance triathlon bike course around Roth and Hilpoltstein, with the famous climb through Hilpoltstein."), 68, False, (("Eckersmühlen", 0.0),)),
    _real(
        "hamburg-classic", N_("Hamburg City Classic"), "hamburg",
        N_("The course of Hamburg's big amateur road race, from the city centre out into the countryside and back."),
        69, False, ((N_("City centre"), 0.0),),
    ),
    _real(
        "transalp-1", N_("Transalp 1: Munich to Achensee"), "bavaria",
        N_("Out of Munich along the Isar to Bad Tölz, past Lake Tegernsee and over the Achenpass to Jenbach. One way."),
        67, False, ((N_("Munich"), 0.0), (N_("Achenpass"), 0.75)), one_way=True,
    ),
    _real(
        "transalp-2", N_("Transalp 2: Jenbach to Sterzing"), "tyrol",
        N_("Through the Inn valley to Innsbruck, then up the old Brenner road to the pass and down to Sterzing. One way."),
        68, False, ((N_("Jenbach"), 0.0), (N_("Innsbruck"), 0.43), (N_("Brenner Pass"), 0.83)), one_way=True,
    ),
    _real(
        "transalp-3", N_("Transalp 3: Sterzing to Bolzano"), "tyrol",
        N_("Down the Eisack valley past Brixen and Klausen to Bolzano on ordinary roads and cycle paths. One way."),
        69, False, ((N_("Sterzing"), 0.0), (N_("Brixen"), 0.43)), one_way=True,
    ),
    _real(
        "transalp-4", N_("Transalp 4: Bolzano to Lake Garda"), "garda",
        N_("From Bolzano along the wine road and the Adige valley past Trento and up the Sarca valley to Riva del Garda. One way."),
        70, False, ((N_("Bolzano"), 0.0), (N_("Trento"), 0.56), (N_("Riva del Garda"), 0.97)), one_way=True,
    ),
    _real("muenchen-starnberg", N_("Munich to Lake Starnberg"), "bavaria", N_("From Munich through the forests to Lake Starnberg, and back."), 66, True, ((N_("Munich"), 0.0), (N_("Starnberg"), 0.5))),
)


def spec_for(route_id: str) -> RouteSpec:
    for spec in HANDBUILT + REAL:
        if spec.id == route_id:
            return spec
    match = GENERATED_ID.match(route_id)
    if match:
        return generated_spec(*(int(part) for part in match.groups()))
    raise NotFound(tr("Unknown route: {route}", route=route_id))


def _geometry(spec: RouteSpec) -> tuple[list[float], list[float]]:
    steps = 2048
    raw: list[tuple[float, float]] = []
    for i in range(steps + 1):
        angle = math.tau * i / steps
        radius = 1.0 + sum(a * math.cos(k * angle + phase) for k, a, phase in spec.harmonics)
        raw.append((radius * math.cos(angle), radius * math.sin(angle)))
    cumulative = [0.0]
    for (x0, z0), (x1, z1) in zip(raw, raw[1:], strict=False):
        cumulative.append(cumulative[-1] + math.hypot(x1 - x0, z1 - z0))
    scale = spec.length_m / cumulative[-1]
    count = round(spec.length_m / SPACING_M)
    xs: list[float] = []
    zs: list[float] = []
    for i in range(count):
        wanted = i * spec.length_m / count / scale
        j = min(max(bisect.bisect_right(cumulative, wanted) - 1, 0), steps - 1)
        span = cumulative[j + 1] - cumulative[j]
        t = (wanted - cumulative[j]) / span if span else 0.0
        xs.append((raw[j][0] + (raw[j + 1][0] - raw[j][0]) * t - raw[0][0]) * scale)
        zs.append((raw[j][1] + (raw[j + 1][1] - raw[j][1]) * t - raw[0][1]) * scale)
    return xs, zs


def _height(points: tuple[tuple[float, float], ...], fraction: float) -> float:
    fractions = [p[0] for p in points]
    i = min(max(bisect.bisect_right(fractions, fraction) - 1, 0), len(points) - 2)
    (f0, h0), (f1, h1) = points[i], points[i + 1]
    t = (fraction - f0) / (f1 - f0)
    return h0 + (h1 - h0) * (0.5 * t + 0.5 * t * t * (3 - 2 * t))


class Route:
    def __init__(self, spec: RouteSpec) -> None:
        self.scenery: dict | None = None
        self.attribution: list[str] = []
        if spec.real:
            document = json.loads(gzip.decompress((DATA / f"{spec.id}.json.gz").read_bytes()))
            spec = replace(spec, length_m=document["length_m"])
            self.x, self.y, self.z = document["x"], document["y"], document["z"]
            self.scenery, self.attribution = document["scenery"], document["attribution"]
        else:
            self.x, self.z = _geometry(spec)
            self.y = [_height(spec.elevation, i / len(self.x)) for i in range(len(self.x))]
        self.spec = spec
        count = len(self.x)
        self.spacing = spec.length_m / (count - 1 if spec.one_way else count)
        half = max(round(GRADE_WINDOW_M / 2 / self.spacing), 1)
        self.grades = [self._grade(i, half) for i in range(count)]

    def _grade(self, i: int, half: int) -> float:
        count = len(self.y)
        if not self.spec.one_way:
            return (self.y[(i + half) % count] - self.y[(i - half) % count]) / (2 * half * self.spacing) * 100
        before, after = max(i - half, 0), min(i + half, count - 1)
        return (self.y[after] - self.y[before]) / ((after - before) * self.spacing) * 100

    @property
    def kind(self) -> str:
        return "one_way" if self.spec.one_way else "out_and_back" if self.spec.out_and_back else "loop"

    def _lerp(self, values: list[float], distance: float) -> float:
        if self.spec.one_way:
            position = min(max(distance, 0.0), self.spec.length_m) / self.spacing
            i = min(int(position), len(values) - 1)
            return values[i] + (values[min(i + 1, len(values) - 1)] - values[i]) * (position - i)
        position = (distance % self.spec.length_m) / self.spacing
        i = int(position) % len(values)
        t = position - int(position)
        return values[i] + (values[(i + 1) % len(values)] - values[i]) * t

    def clamp(self, distance: float) -> float:
        if self.spec.one_way:
            return min(max(distance, 0.0), self.spec.length_m)
        return distance % self.spec.length_m

    def elevation_at(self, distance: float) -> float:
        return self._lerp(self.y, distance)

    def grade_at(self, distance: float) -> float:
        return self._lerp(self.grades, distance)

    @property
    def ascent_per_lap(self) -> float:
        ends = self.y[1:] if self.spec.one_way else self.y[1:] + self.y[:1]
        return sum(max(b - a, 0.0) for a, b in zip(self.y, ends, strict=False))

    def summary(self) -> dict:
        spec = self.spec
        return {
            "id": spec.id,
            "name": spec.title(),
            "region": spec.region,
            "kind": self.kind,
            "description": tr(spec.description),
            "length_m": spec.length_m,
            "ascent_m": round(self.ascent_per_lap),
            "max_grade": round(max(self.grades), 1),
            "start_points": [{"name": tr(n), "distance_m": f * spec.length_m} for n, f in spec.start_points],
            "profile": [round(self.elevation_at(spec.length_m * i / 100), 1) for i in range(101)],
        }

    def detail(self) -> dict:
        return {
            **self.summary(),
            "seed": self.spec.seed,
            "real": self.spec.real,
            "lane": 0.0 if self.spec.out_and_back else 1.4,
            "attribution": self.attribution,
            "spacing_m": self.spacing,
            "x": [round(v, 2) for v in self.x],
            "y": [round(v, 2) for v in self.y],
            "z": [round(v, 2) for v in self.z],
            "biomes": [{"from_m": f * self.spec.length_m, "kind": k} for f, k in self.spec.biomes],
        }


@lru_cache(maxsize=8)
def load_route(route_id: str) -> Route:
    return Route(spec_for(route_id))


def regions() -> list[dict]:
    return [{**r, "name": tr(r["name"]), "description": tr(r["description"])} for r in REGIONS]


def list_routes() -> list[dict]:
    return [load_route(spec.id).summary() for spec in REAL + HANDBUILT]
