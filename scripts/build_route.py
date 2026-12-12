import gzip
import hashlib
import heapq
import json
import math
import random
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "routes"
OUTPUT = ROOT / "backend" / "leocycle" / "world" / "data"
AGENT = "map-data-fetch"
OVERPASS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
)
SPACING = 5.0
LANE = 1.6
MAX_SLOPE = 0.14
STEEPEST = 0.12
DEAD_END_POINTS = 40
DEAD_END_WIDTH = 3.5
DEAD_END_AREA = 250
SINGLE_BOX_DEGREES = 0.35
BOX_LENGTH = 10_000.0
BOX_MARGIN = (0.03, 0.045)
CORRIDOR_LIMIT = 150
CORRIDOR_PIECE = 50
TREE_GAP = 11.0
CORNER_POINTS = 3
NEAR_STEP = 10.0
NEAR_REACH = 150.0
NEAR_TILE = 320.0
FAR_STEP = 80.0
FAR_TILE = 1280.0
GROUND = {"grass": 0, "forest": 1, "field": 2, "urban": 3, "rock": 4, "sand": 5, "water": 6, "scrub": 7}
HIGHWAY_COST = {
    "cycleway": 0.8, "residential": 1.0, "living_street": 1.0, "service": 1.1, "tertiary": 1.0, "secondary": 1.05,
    "unclassified": 1.0, "primary": 1.3, "path": 1.2, "track": 1.4, "pedestrian": 1.2, "footway": 1.6,
    "tertiary_link": 1.0, "secondary_link": 1.05, "primary_link": 1.3,
}
PAVED = {"asphalt", "paved", "concrete", "paving_stones"}
ROAD_WIDTH = {"primary": 9.0, "secondary": 8.0, "tertiary": 7.0, "residential": 6.0, "unclassified": 5.5,
              "living_street": 5.0, "service": 4.0, "cycleway": 2.5, "pedestrian": 5.0, "track": 3.0, "path": 1.8, "footway": 1.8}

CREDIT_AUSTRIA = "Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich, CC BY 3.0 AT"
STAGE_ROADS = {
    "primary", "secondary", "tertiary", "unclassified", "residential", "primary_link", "secondary_link", "tertiary_link",
    "track", "service",
}

ROUTES = {
    "sa-calobra": {
        "waypoints": [(39.85103, 2.79912), (39.82754, 2.81799)],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service"},
        "out_and_back": True,
        "elevation": "ign",
        "building_reach": 220,
        "feature_reach": 260,
        "landmarks": [],
    },
    "berlin-mitte": {
        "waypoints": [
            (52.51450, 13.35010), (52.51625, 13.37700), (52.51628, 13.37810), (52.51710, 13.38890), (52.51750, 13.39900),
            (52.51200, 13.39050), (52.50960, 13.37660), (52.50950, 13.36200), (52.51450, 13.35010),
        ],
        "out_and_back": False,
        "elevation": "terrarium",
        "building_reach": 130,
        "feature_reach": 180,
        "landmarks": [
            {"kind": "gate", "at": (52.516275, 13.377704)},
            {"kind": "column", "at": (52.514543, 13.350119)},
        ],
    },
    "erkner": {
        "waypoints": [
            (52.4247, 13.7525), (52.3873, 13.7458), (52.3836, 13.7678), (52.3752, 13.7832), (52.3493, 13.8305),
            (52.3412, 13.8803), (52.3623, 13.8779), (52.3889, 13.8883), (52.3727, 13.8583), (52.3640, 13.8400), (52.3965, 13.8305),
            (52.3640, 13.8400), (52.3778, 13.7975), (52.4247, 13.7525),
        ],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "primary_link", "secondary_link", "tertiary_link"} | {"cycleway", "track", "path"},
        "out_and_back": False,
        "elevation": "terrarium",
        "building_reach": 70,
        "feature_reach": 150,
        "landmarks": [],
    },
    "roth": {
        "waypoints": [
            (49.2178, 11.1456), (49.1898, 11.1094), (49.1609, 11.1268), (49.1327, 11.1260), (49.1301, 11.1504), (49.1075, 11.1863),
            (49.1067, 11.2179), (49.0880, 11.2200), (49.0460, 11.3526), (49.0767, 11.3417), (49.1049, 11.3381), (49.1136, 11.3074),
            (49.1448, 11.2605), (49.1317, 11.2121), (49.1487, 11.2178), (49.1894, 11.1921), (49.1836, 11.2123), (49.1838, 11.2606),
            (49.2005, 11.2500), (49.1894, 11.1921), (49.2063, 11.1933), (49.2126, 11.1704), (49.2178, 11.1456),
        ],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "primary_link", "secondary_link", "tertiary_link"},
        "out_and_back": False,
        "elevation": "terrarium",
        "building_reach": 40,
        "feature_reach": 80,
        "landmarks": [],
    },
    "hamburg-classic": {
        "waypoints": [
            (53.5595, 9.9920), (53.5600, 9.9500), (53.5635, 9.9300), (53.5704, 9.8996), (53.5730, 9.8600), (53.5997, 9.8426),
            (53.6560, 9.7990), (53.6303, 9.7388), (53.5900, 9.7060), (53.5845, 9.7440), (53.5800, 9.7900), (53.5660, 9.7880),
            (53.5600, 9.8150), (53.5465, 9.8890), (53.5459, 9.9174), (53.5497, 9.9620), (53.5485, 9.9800), (53.5513, 10.0007),
            (53.5595, 9.9920),
        ],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "primary_link", "secondary_link", "tertiary_link"},
        "out_and_back": False,
        "elevation": "terrarium",
        "building_reach": 30,
        "feature_reach": 150,
        "landmarks": [],
    },
    "esporles": {
        "waypoints": [(39.6128, 2.5854), (39.6201, 2.6247), (39.6692, 2.5776), (39.6665, 2.5560), (39.6273, 2.5283), (39.6128, 2.5854)],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "primary_link", "secondary_link", "tertiary_link"},
        "out_and_back": False,
        "elevation": "ign",
        "building_reach": 120,
        "feature_reach": 200,
        "landmarks": [],
    },
    "genova": {
        "waypoints": [
            (39.5640, 2.6007), (39.5903, 2.5895), (39.5867, 2.6156), (39.5718, 2.6242), (39.5542, 2.6091), (39.5471, 2.5946),
            (39.5532, 2.5969), (39.5640, 2.6007),
        ],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "primary_link", "secondary_link", "tertiary_link"},
        "out_and_back": False,
        "elevation": "ign",
        "building_reach": 100,
        "feature_reach": 180,
        "landmarks": [],
    },
    "kesselberg": {
        "waypoints": [
            (47.6590, 11.3680), (47.6361, 11.3541), (47.5857, 11.3076), (47.5782, 11.3644), (47.5987, 11.4178),
            (47.6800, 11.5790), (47.7516, 11.5258), (47.7090, 11.4126), (47.6590, 11.3680),
        ],
        "only": {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "primary_link", "secondary_link", "tertiary_link"},
        "out_and_back": False,
        "elevation": "terrarium",
        "building_reach": 60,
        "feature_reach": 120,
        "landmarks": [],
    },
    "muenchen-starnberg": {
        "waypoints": [(48.10270, 11.55480), (48.07680, 11.53660), (48.03100, 11.45000), (47.99960, 11.34640)],
        "out_and_back": True,
        "elevation": "terrarium",
        "building_reach": 70,
        "feature_reach": 150,
        "landmarks": [],
    },
    "transalp-1": {
        "waypoints": [
        (48.072, 11.532), (47.9105, 11.4266), (47.8164, 11.4805), (47.761, 11.5596), (47.7508, 11.739),
        (47.7099, 11.7543), (47.6445, 11.7449), (47.6118, 11.6501), (47.6046, 11.6359), (47.5276, 11.7056),
        (47.46, 11.7149), (47.4239, 11.7498), (47.3915, 11.7717),
        ],
        "only": STAGE_ROADS,
        "paved_tracks": True,
        "out_and_back": False,
        "one_way": True,
        "elevation": "terrarium",
        "building_reach": 60,
        "feature_reach": 100,
        "tree_gap": 24,
        "near_reach": 25,
        "near_tile": 160.0,
        "credit": [CREDIT_AUSTRIA],
        "landmarks": [],
    },
    "transalp-2": {
        "waypoints": [
        (47.3915, 11.7717), (47.345, 11.7084), (47.2936, 11.5907), (47.2817, 11.5075), (47.2654, 11.3928),
        (47.1863, 11.404), (47.1312, 11.4537), (47.0908, 11.4666), (47.038, 11.4798), (47.0074, 11.5067),
        (46.8963, 11.4319),
        ],
        "only": STAGE_ROADS,
        "paved_tracks": True,
        "out_and_back": False,
        "one_way": True,
        "elevation": "terrarium",
        "building_reach": 60,
        "feature_reach": 100,
        "tree_gap": 24,
        "near_reach": 25,
        "near_tile": 160.0,
        "credit": [CREDIT_AUSTRIA],
        "landmarks": [],
    },
    "transalp-3": {
        "waypoints": [
        (46.8963, 11.4319), (46.7865, 11.6129), (46.7164, 11.6578), (46.6399, 11.5663), (46.5983, 11.5319),
        (46.5341, 11.492), (46.4985, 11.3547),
        ],
        "only": STAGE_ROADS | {"cycleway"},
        "paved_tracks": True,
        "out_and_back": False,
        "one_way": True,
        "elevation": "terrarium",
        "building_reach": 60,
        "feature_reach": 100,
        "tree_gap": 24,
        "near_reach": 25,
        "near_tile": 160.0,
        "landmarks": [],
    },
    "transalp-4": {
        "waypoints": [
        (46.4985, 11.3547), (46.4135, 11.2469), (46.3864, 11.2549), (46.3415, 11.2423), (46.3135, 11.2235),
        (46.2396, 11.211), (46.2154, 11.1207), (46.1397, 11.1102), (46.0664, 11.1257), (46.0788, 10.9994),
        (46.0458, 10.9515), (45.9615, 10.9111), (45.9181, 10.886), (45.8881, 10.8397),
        ],
        "only": STAGE_ROADS,
        "paved_tracks": True,
        "out_and_back": False,
        "one_way": True,
        "elevation": "terrarium",
        "building_reach": 60,
        "feature_reach": 100,
        "tree_gap": 24,
        "near_reach": 25,
        "near_tile": 160.0,
        "landmarks": [],
    },
}


def fetch(url: str, data: bytes | None = None, valid=lambda body: True) -> bytes:
    CACHE.mkdir(parents=True, exist_ok=True)
    key = CACHE / hashlib.sha256(url.encode() + (data or b"")).hexdigest()
    if key.is_file() and valid(key.read_bytes()):
        return key.read_bytes()
    request = urllib.request.Request(url, data=data, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=180) as response:
        body = response.read()
    if not valid(body):
        raise ValueError("unexpected answer")
    key.write_bytes(body)
    return body


def overpass(query: str) -> list[dict]:
    data = urllib.parse.urlencode({"data": f"[out:json][timeout:170];{query}"}).encode()
    failures = []
    for attempt in range(12):
        server = OVERPASS[attempt % len(OVERPASS)]
        try:
            return json.loads(fetch(server, data, lambda body: body.lstrip().startswith(b"{") and b'"elements"' in body))["elements"]
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as error:
            failures.append(f"{server}: {error}")
            time.sleep(min(10 * (attempt + 1), 60))
    sys.exit("map download failed:\n" + "\n".join(failures))


def street_boxes(waypoints: list[tuple[float, float]]) -> list[str]:
    lats, lons = [w[0] for w in waypoints], [w[1] for w in waypoints]
    if max(lats) - min(lats) <= SINGLE_BOX_DEGREES and max(lons) - min(lons) <= SINGLE_BOX_DEGREES:
        return [f"{min(lats) - 0.012},{min(lons) - 0.018},{max(lats) + 0.012},{max(lons) + 0.018}"]
    projection = Projection(*waypoints[0])
    flat = [projection.xz(*w) for w in waypoints]
    dense = [flat[0]]
    for a, b in zip(flat, flat[1:], strict=False):
        parts = max(math.ceil(math.dist(a, b) / BOX_LENGTH), 1)
        dense += [(a[0] + (b[0] - a[0]) * k / parts, a[1] + (b[1] - a[1]) * k / parts) for k in range(1, parts + 1)]
    boxes = []
    for a, b in zip(dense, dense[1:], strict=False):
        (lat_a, lon_a), (lat_b, lon_b) = projection.latlon(*a), projection.latlon(*b)
        boxes.append(
            f"{min(lat_a, lat_b) - BOX_MARGIN[0]:.5f},{min(lon_a, lon_b) - BOX_MARGIN[1]:.5f},"
            f"{max(lat_a, lat_b) + BOX_MARGIN[0]:.5f},{max(lon_a, lon_b) + BOX_MARGIN[1]:.5f}"
        )
    return boxes


def street_query(box: str, only: set[str] | None, filtered: bool) -> str:
    if only and filtered:
        return f'way["highway"~"^({"|".join(sorted(only))})$"]({box});out body geom;'
    return f'way["highway"]({box});out body geom;'


def corridor_pieces(points: list[str]) -> list[list[str]]:
    if len(points) <= CORRIDOR_LIMIT:
        return [points]
    return [points[i : i + CORRIDOR_PIECE + 1] for i in range(0, len(points) - 1, CORRIDOR_PIECE)]


def merged(batches: list[list[dict]]) -> list[dict]:
    seen: set[tuple[str, int]] = set()
    out = []
    for batch in batches:
        for element in batch:
            key = (element["type"], element["id"])
            if key not in seen:
                seen.add(key)
                out.append(element)
    return out


def overpass_streets(waypoints: list[tuple[float, float]], only: set[str] | None) -> list[dict]:
    boxes = street_boxes(waypoints)
    return merged([overpass(street_query(box, only, len(boxes) > 1)) for box in boxes])


def overpass_along(query, points: list[str]) -> list[dict]:
    return merged([overpass(query(",".join(piece))) for piece in corridor_pieces(points)])


class Projection:
    def __init__(self, lat: float, lon: float) -> None:
        self.lat, self.lon = lat, lon
        self.kx = 111320 * math.cos(math.radians(lat))
        self.kz = 111320.0

    def xz(self, lat: float, lon: float) -> tuple[float, float]:
        return (lon - self.lon) * self.kx, -(lat - self.lat) * self.kz

    def latlon(self, x: float, z: float) -> tuple[float, float]:
        return self.lat - z / self.kz, self.lon + x / self.kx


class IgnElevation:
    SIZE = 0.02
    CREDIT = "Terrain: MDT05, CC BY 4.0 scne.es"

    def __init__(self) -> None:
        self.tiles: dict[tuple[int, int], tuple] = {}

    def _tile(self, row: int, col: int) -> tuple:
        if (row, col) not in self.tiles:
            south, west, margin = row * self.SIZE, col * self.SIZE, 0.0002
            url = (
                "https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage"
                f"&coverageId=Elevacion4258_5&subset=Lat({south - margin:.5f},{south + self.SIZE + margin:.5f})"
                f"&subset=Long({west - margin:.5f},{west + self.SIZE + margin:.5f})&format=application/asc"
            )
            text = fetch(url).decode("latin-1")
            lines = text[text.index("ncols"):].splitlines()
            header = {}
            while len(parts := lines[len(header)].split()) == 2 and parts[0][0].isalpha():
                header[parts[0].lower()] = float(parts[1])
            rows = []
            for line in lines[len(header):]:
                if line.startswith("--"):
                    break
                if line.strip():
                    rows.append([float(v) for v in line.split()])
            dx = header.get("cellsize", header.get("dx"))
            dy = header.get("cellsize", header.get("dy"))
            self.tiles[row, col] = (header["xllcorner"], header["yllcorner"], dx, dy, rows, header.get("nodata_value"))
        return self.tiles[row, col]

    def at(self, lat: float, lon: float) -> float:
        west, south, dx, dy, rows, missing = self._tile(math.floor(lat / self.SIZE), math.floor(lon / self.SIZE))

        def value(r: int, c: int) -> float:
            v = rows[min(max(r, 0), len(rows) - 1)][min(max(c, 0), len(rows[0]) - 1)]
            return 0.0 if v == missing or v < -100 else v

        c = (lon - west) / dx - 0.5
        r = len(rows) - 1 - ((lat - south) / dy - 0.5)
        r0, c0 = math.floor(r), math.floor(c)
        tr, tc = r - r0, c - c0
        top = value(r0, c0) * (1 - tc) + value(r0, c0 + 1) * tc
        bottom = value(r0 + 1, c0) * (1 - tc) + value(r0 + 1, c0 + 1) * tc
        return top * (1 - tr) + bottom * tr


def decode_png(data: bytes) -> tuple[int, int, list[bytearray]]:
    position, packed, width, height, channels = 8, b"", 0, 0, 3
    while position < len(data):
        length, kind = struct.unpack(">I4s", data[position:position + 8])
        body = data[position + 8:position + 8 + length]
        if kind == b"IHDR":
            width, height = struct.unpack(">II", body[:8])
            channels = {2: 3, 6: 4}[body[9]]
        elif kind == b"IDAT":
            packed += body
        position += length + 12
    raw = zlib.decompress(packed)
    stride = width * channels
    rows: list[bytearray] = []
    previous = bytearray(stride)
    for y in range(height):
        method = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            left = line[i - channels] if i >= channels else 0
            up = previous[i]
            corner = previous[i - channels] if i >= channels else 0
            if method == 1:
                line[i] = (line[i] + left) & 255
            elif method == 2:
                line[i] = (line[i] + up) & 255
            elif method == 3:
                line[i] = (line[i] + (left + up) // 2) & 255
            elif method == 4:
                guess = left + up - corner
                pa, pb, pc = abs(guess - left), abs(guess - up), abs(guess - corner)
                line[i] = (line[i] + (left if pa <= pb and pa <= pc else up if pb <= pc else corner)) & 255
        rows.append(line)
        previous = line
    return width, channels, rows


class TerrariumElevation:
    ZOOM = 14
    CREDIT = (
        "Terrain: Mapzen Terrain Tiles; SRTM data courtesy of the U.S. Geological Survey; "
        "produced using Copernicus data and information funded by the European Union - EU-DEM layers"
    )

    def __init__(self) -> None:
        self.tiles: dict[tuple[int, int], tuple] = {}

    def _pixel(self, px: int, py: int) -> float:
        key = (px // 256, py // 256)
        if key not in self.tiles:
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{self.ZOOM}/{key[0]}/{key[1]}.png"
            self.tiles[key] = decode_png(fetch(url))
        _, channels, rows = self.tiles[key]
        line, i = rows[py % 256], (px % 256) * channels
        return line[i] * 256 + line[i + 1] + line[i + 2] / 256 - 32768

    def at(self, lat: float, lon: float) -> float:
        dlat, dlon = 40 / 111320, 40 / (111320 * math.cos(math.radians(lat)))
        return sum(self._point(lat + i * dlat, lon + j * dlon) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9

    def _point(self, lat: float, lon: float) -> float:
        scale = 256 * 2**self.ZOOM
        x = (lon + 180) / 360 * scale - 0.5
        y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * scale - 0.5
        x0, y0 = math.floor(x), math.floor(y)
        tx, ty = x - x0, y - y0
        top = self._pixel(x0, y0) * (1 - tx) + self._pixel(x0 + 1, y0) * tx
        bottom = self._pixel(x0, y0 + 1) * (1 - tx) + self._pixel(x0 + 1, y0 + 1) * tx
        return top * (1 - ty) + bottom * ty


def largest_network(edges: dict[int, list]) -> set[int]:
    seen: set[int] = set()
    largest: set[int] = set()
    for first in edges:
        if first in seen:
            continue
        group, waiting = {first}, [first]
        while waiting:
            for after, *_ in edges[waiting.pop()]:
                if after not in group:
                    group.add(after)
                    waiting.append(after)
        seen |= group
        if len(group) > len(largest):
            largest = group
    return largest


def cycle_track(tags: dict) -> bool:
    kind = tags.get("highway")
    if kind == "cycleway":
        return tags.get("surface", "asphalt") in PAVED
    return kind not in ("track", "path") or (tags.get("surface") in PAVED and tags.get("bicycle") in ("designated", "yes"))


def shortest_path(
    ways: list[dict], projection: Projection, waypoints: list, only: set[str] | None, paved_tracks: bool = False
) -> list[tuple[float, float, bool]]:
    points: dict[int, tuple[float, float]] = {}
    edges: dict[int, list[tuple[int, float, bool]]] = {}
    for way in ways:
        tags = way.get("tags", {})
        factor = HIGHWAY_COST.get(tags.get("highway"))
        if only and tags.get("highway") not in only:
            continue
        if paved_tracks and not cycle_track(tags):
            continue
        if factor is None or "sac_scale" in tags or tags.get("access") == "private" or tags.get("bicycle") == "no":
            continue
        raised = tags.get("bridge", "no") != "no" or tags.get("tunnel", "no") != "no"
        for node, at in zip(way["nodes"], way["geometry"], strict=True):
            points[node] = projection.xz(at["lat"], at["lon"])
        for a, b in zip(way["nodes"], way["nodes"][1:], strict=False):
            cost = math.dist(points[a], points[b]) * factor
            edges.setdefault(a, []).append((b, cost, raised))
            edges.setdefault(b, []).append((a, cost, raised))

    network = largest_network(edges)

    def nearest(lat: float, lon: float) -> int:
        wanted = projection.xz(lat, lon)
        return min(network, key=lambda n: math.dist(points[n], wanted))

    stops = [nearest(*w) for w in waypoints]
    route: list[tuple[float, float, bool]] = [(*points[stops[0]], False)]
    for start, goal in zip(stops, stops[1:], strict=False):
        best, came, queue = {start: 0.0}, {}, [(0.0, start)]
        while queue:
            cost, node = heapq.heappop(queue)
            if node == goal:
                break
            if cost > best[node]:
                continue
            for after, step, raised in edges[node]:
                total = cost + step
                if total < best.get(after, math.inf):
                    best[after], came[after] = total, (node, raised)
                    heapq.heappush(queue, (total, after))
        if goal != start and goal not in came:
            sys.exit(f"no road connects the waypoints {start} and {goal}")
        leg = []
        node = goal
        while node != start:
            before, raised = came[node]
            leg.append((*points[node], raised))
            node = before
        route.extend(reversed(leg))
    return route


def resample(line: list[tuple[float, float, bool]], spacing: float) -> list[tuple[float, float, bool]]:
    cumulative = [0.0]
    for a, b in zip(line, line[1:], strict=False):
        cumulative.append(cumulative[-1] + math.dist(a[:2], b[:2]))
    count = max(round(cumulative[-1] / spacing), 2)
    out, j = [], 0
    for i in range(count + 1):
        wanted = cumulative[-1] * i / count
        while j < len(line) - 2 and cumulative[j + 1] < wanted:
            j += 1
        span = cumulative[j + 1] - cumulative[j]
        t = (wanted - cumulative[j]) / span if span else 0.0
        a, b = line[j], line[j + 1]
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[2]))
    return out


def enclosed(ring: list[tuple[float, float, bool]]) -> float:
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1], strict=True))) / 2


def without_dead_ends(line: list[tuple[float, float, bool]], closed: bool = True) -> list[tuple[float, float, bool]]:
    out: list[tuple[float, float, bool]] = []
    i = 0
    while i < len(line):
        out.append(line[i])
        back = i
        for j in range(i + 3, min(i + DEAD_END_POINTS + 1, len(line))):
            if math.dist(line[i][:2], line[j][:2]) < DEAD_END_WIDTH and enclosed(line[i:j]) < DEAD_END_AREA:
                back = j
        i = back + 1
    reach = min(DEAD_END_POINTS, len(out) // 4) if closed else 0
    seam = [
        (head + len(out) - 1 - tail, head, tail)
        for head in range(reach)
        for tail in range(len(out) - reach, len(out))
        if math.dist(out[head][:2], out[tail][:2]) < DEAD_END_WIDTH and enclosed(out[tail:] + out[: head + 1]) < DEAD_END_AREA
    ]
    if seam:
        _, head, tail = max(seam)
        out = out[head : tail + 1]
    return out


def rounded(line: list[tuple[float, float, bool]], closed: bool) -> list[tuple[float, float, bool]]:
    count = len(line)
    out = []
    for i, (x, z, raised) in enumerate(line):
        reach = CORNER_POINTS if closed else min(CORNER_POINTS, i, count - 1 - i)
        window = [line[(i + k) % count] for k in range(-reach, reach + 1)] if reach else [(x, z, raised)]
        out.append((sum(p[0] for p in window) / len(window), sum(p[1] for p in window) / len(window), raised))
    return out


def averaged(values: list[float], reach: int) -> list[float]:
    out = []
    for i in range(len(values)):
        width = min(reach, i, len(values) - 1 - i)
        window = values[i - width:i + width + 1]
        out.append(sum(window) / len(window))
    return out


def heights_along(line: list[tuple[float, float, bool]], projection: Projection, ground, reach: int) -> list[float]:
    heights = [ground.at(*projection.latlon(x, z)) for x, z, _ in line]
    i = 1
    while i < len(line) - 1:
        if not line[i][2]:
            i += 1
            continue
        end = i
        while end < len(line) - 1 and line[end][2]:
            end += 1
        first, last = max(i - 3, 0), min(end + 2, len(line) - 1)
        for k in range(first + 1, last):
            heights[k] = heights[first] + (heights[last] - heights[first]) * (k - first) / (last - first)
        i = end + 1
    heights = averaged(averaged(heights, reach), 5)
    limit = MAX_SLOPE * SPACING
    for _ in range(40):
        for i in range(1, len(heights)):
            rise = heights[i] - heights[i - 1]
            if abs(rise) > limit:
                excess = (abs(rise) - limit) / 2 * math.copysign(1, rise)
                heights[i] -= excess
                heights[i - 1] += excess
    return heights


def beside(line: list, heights: list[float], offset: float) -> list[tuple[float, float, float]]:
    out = []
    for i, (x, z, _) in enumerate(line):
        a, b = line[max(i - 2, 0)], line[min(i + 2, len(line) - 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dz) or 1.0
        out.append((x - dz / length * offset, z + dx / length * offset, heights[i]))
    return out


def turn(end: tuple, other: tuple, towards: tuple) -> list[tuple[float, float, float]]:
    cx, cz = (end[0] + other[0]) / 2, (end[1] + other[1]) / 2
    radius = math.dist(end[:2], other[:2]) / 2
    start = math.atan2(end[1] - cz, end[0] - cx)
    ahead = math.atan2(towards[1], towards[0])
    sweep = math.pi if math.sin(ahead - start) > 0 else -math.pi
    return [(cx + radius * math.cos(start + sweep * k / 4), cz + radius * math.sin(start + sweep * k / 4), end[2]) for k in (1, 2, 3)]


def ridden_line(line: list, heights: list[float], out_and_back: bool, one_way: bool = False) -> list[tuple[float, float, float]]:
    if one_way:
        return beside(line, heights, 0.0)
    if not out_and_back:
        return beside(line, heights, 0.0)[:-1]
    out = beside(line, heights, LANE)
    back = beside(line, heights, -LANE)[::-1]
    forward = (line[-1][0] - line[-3][0], line[-1][1] - line[-3][1])
    backward = (line[0][0] - line[2][0], line[0][1] - line[2][1])
    return out + turn(out[-1], back[0], forward) + back + turn(back[-1], out[0], backward)


def within_slope(values: list[float], limit: float) -> list[float]:
    high, low = list(values), list(values)
    for i in range(1, len(values)):
        high[i] = min(high[i], high[i - 1] + limit)
        low[i] = max(low[i], low[i - 1] - limit)
    for i in range(len(values) - 2, -1, -1):
        high[i] = min(high[i], high[i + 1] + limit)
        low[i] = max(low[i], low[i + 1] - limit)
    return [(a + b) / 2 for a, b in zip(high, low, strict=True)]


def gentle(heights: list[float], spacing: float, steepest: float, closed: bool = True) -> list[float]:
    count = len(heights)
    if closed:
        out = [sum(heights[(i + k) % count] for k in range(-4, 5)) / 9 for i in range(count)]
    else:
        return within_slope(averaged(heights, 4), steepest * spacing)
    limit = steepest * spacing
    for _ in range(5000):
        changed = False
        for i in range(count):
            rise = out[i] - out[i - 1]
            if abs(rise) > limit + 0.001:
                excess = (abs(rise) - limit) / 2 * math.copysign(1, rise)
                out[i] -= excess
                out[i - 1] += excess
                changed = True
        if not changed:
            break
    return out


def uniform(loop: list[tuple[float, float, float]], closed: bool = True) -> tuple[list[float], list[float], list[float], float]:
    closed_line = loop + [loop[0]] if closed else loop
    cumulative = [0.0]
    for a, b in zip(closed_line, closed_line[1:], strict=False):
        cumulative.append(cumulative[-1] + math.dist(a[:2], b[:2]))
    total = cumulative[-1]
    count = round(total / SPACING)
    xs, ys, zs, j = [], [], [], 0
    for i in range(count if closed else count + 1):
        wanted = min(total * i / count, total)
        while cumulative[j + 1] < wanted:
            j += 1
        span = cumulative[j + 1] - cumulative[j]
        t = (wanted - cumulative[j]) / span if span else 0.0
        a, b = closed_line[j], closed_line[j + 1]
        xs.append(a[0] + (b[0] - a[0]) * t)
        zs.append(a[1] + (b[1] - a[1]) * t)
        ys.append(a[2] + (b[2] - a[2]) * t)
    return xs, ys, zs, total


class Nearby:
    CELL = 50.0

    def __init__(self, points: list[tuple]) -> None:
        self.cells: dict[tuple[int, int], list[tuple]] = {}
        for point in points:
            self.cells.setdefault((int(point[0] // self.CELL), int(point[1] // self.CELL)), []).append(point)

    def closest(self, x: float, z: float, reach: float) -> tuple[float, tuple | None]:
        best, found = reach, None
        span = int(reach // self.CELL) + 1
        cx, cz = int(x // self.CELL), int(z // self.CELL)
        for i in range(cx - span, cx + span + 1):
            for j in range(cz - span, cz + span + 1):
                for point in self.cells.get((i, j), ()):
                    away = math.hypot(point[0] - x, point[1] - z)
                    if away < best:
                        best, found = away, point
        return best, found


class Cover:
    CELL = 10.0

    def __init__(self, areas: list, points: list, margin: float) -> None:
        self.x0 = min(p[0] for p in points) - margin
        self.z0 = min(p[1] for p in points) - margin
        self.cols = int((max(p[0] for p in points) + margin - self.x0) / self.CELL) + 1
        self.rows = int((max(p[1] for p in points) + margin - self.z0) / self.CELL) + 1
        self.cells = bytearray([255]) * (self.cols * self.rows)
        for kind, ring in areas:
            self._fill(GROUND[kind], ring)

    def _fill(self, code: int, ring: list) -> None:
        crossings: dict[int, list[float]] = {}
        for (x0, z0), (x1, z1) in zip(ring, ring[1:] + ring[:1], strict=True):
            low, high = sorted((z0, z1))
            first = max(math.ceil((low - self.z0) / self.CELL - 0.5), 0)
            last = min(math.ceil((high - self.z0) / self.CELL - 0.5), self.rows)
            for row in range(first, last):
                z = self.z0 + (row + 0.5) * self.CELL
                crossings.setdefault(row, []).append(x0 + (x1 - x0) * (z - z0) / (z1 - z0))
        for row, xs in crossings.items():
            xs.sort()
            for left, right in zip(xs[::2], xs[1::2], strict=False):
                start = max(math.ceil((left - self.x0) / self.CELL - 0.5), 0)
                end = min(math.ceil((right - self.x0) / self.CELL - 0.5), self.cols)
                if end > start:
                    start += row * self.cols
                    end += row * self.cols
                    self.cells[start:end] = bytes([code]) * (end - start)

    def at(self, x: float, z: float) -> int | None:
        col, row = int((x - self.x0) / self.CELL), int((z - self.z0) / self.CELL)
        if not (0 <= col < self.cols and 0 <= row < self.rows):
            return None
        code = self.cells[row * self.cols + col]
        return None if code == 255 else code


def ground_kind(tags: dict) -> str | None:
    land, natural = tags.get("landuse"), tags.get("natural")
    if land == "forest" or natural == "wood":
        return "forest"
    if natural == "scrub":
        return "scrub"
    if natural in ("bare_rock", "scree", "cliff"):
        return "rock"
    if natural in ("beach", "sand"):
        return "sand"
    if natural == "water" or tags.get("waterway") == "riverbank":
        return "water"
    if land in ("farmland", "vineyard", "orchard", "allotments"):
        return "field"
    if land in ("residential", "commercial", "retail", "industrial"):
        return "urban"
    if land in ("meadow", "grass") or tags.get("leisure") == "park":
        return "grass"
    return None


def rings_of(element: dict, projection: Projection) -> list[list[tuple[float, float]]]:
    if element["type"] == "way":
        return [[projection.xz(p["lat"], p["lon"]) for p in element.get("geometry", [])]]
    pieces = [
        [projection.xz(p["lat"], p["lon"]) for p in m["geometry"]]
        for m in element.get("members", [])
        if m.get("role") != "inner" and m.get("geometry")
    ]
    rings = []
    while pieces:
        ring = pieces.pop()
        joined = True
        while joined and ring[0] != ring[-1]:
            joined = False
            for i, piece in enumerate(pieces):
                if piece[0] == ring[-1]:
                    ring += piece[1:]
                elif piece[-1] == ring[-1]:
                    ring += piece[::-1][1:]
                else:
                    continue
                pieces.pop(i)
                joined = True
                break
        rings.append(ring)
    return rings


def terrain(near_road: Nearby, path: list, projection: Projection, ground, cover: Cover, sea: bool, near_reach: float = NEAR_REACH, near_tile: float = NEAR_TILE) -> dict:
    default = GROUND["scrub"] if sea else GROUND["grass"]

    def sample(x: float, z: float, step: float) -> tuple[int, int]:
        height = ground.at(*projection.latlon(x, z))
        found = cover.at(x, z)
        kind = default if found is None else found
        if sea and height <= 0.3:
            kind, height = GROUND["water"], -4.0
        away, road = near_road.closest(x, z, 26.0 if step == NEAR_STEP else 60.0)
        if road is not None:
            flat = 7.0 if step == NEAR_STEP else 40.0
            blend = min(max((away - flat) / 18.0, 0.0), 1.0)
            height = height * blend + (road[2] - 0.25) * (1 - blend)
            if away < 5.0 and kind in (GROUND["water"], GROUND["forest"]):
                kind = default
        return round(height * 10), kind

    def tile(x0: float, z0: float, size: float, step: float, skip=frozenset()) -> dict:
        n = round(size / step)
        heights, kinds = [], []
        for row in range(n + 1):
            for col in range(n + 1):
                h, k = sample(x0 + col * step, z0 + row * step, step)
                heights.append(h)
                kinds.append(k)
        out = {"x": x0, "z": z0, "step": step, "n": n, "h": heights, "k": kinds}
        if skip:
            out["skip"] = sorted(skip)
        return out

    def around(size: float, reach: float) -> set[tuple[int, int]]:
        keys = set()
        span = math.ceil(reach / size)
        for x, z, _ in path[::5]:
            cx, cz = math.floor(x / size), math.floor(z / size)
            for i in range(cx - span, cx + span + 1):
                for j in range(cz - span, cz + span + 1):
                    dx = max(i * size - x, 0, x - (i + 1) * size)
                    dz = max(j * size - z, 0, z - (j + 1) * size)
                    if math.hypot(dx, dz) <= reach:
                        keys.add((i, j))
        return keys

    near = around(near_tile, near_reach)
    far = around(FAR_TILE, 2200.0)
    n = round(FAR_TILE / FAR_STEP)
    per = round(near_tile / FAR_STEP)
    tiles = [tile(i * near_tile, j * near_tile, near_tile, NEAR_STEP) for i, j in sorted(near)]
    ratio = round(FAR_TILE / near_tile)
    for i, j in sorted(far):
        covered = frozenset(
            row * n + col
            for row in range(n)
            for col in range(n)
            if (i * ratio + col // per, j * ratio + row // per) in near
        )
        if len(covered) < n * n:
            tiles.append(tile(i * FAR_TILE, j * FAR_TILE, FAR_TILE, FAR_STEP, covered))
    return {"tiles": tiles}


def thin(line: list, tolerance: float) -> list:
    if len(line) < 3:
        return line
    (ax, az), (bx, bz) = line[0], line[-1]
    length = math.hypot(bx - ax, bz - az)

    def away(p) -> float:
        if not length:
            return math.dist(p, line[0])
        return abs((bx - ax) * (az - p[1]) - (ax - p[0]) * (bz - az)) / length

    index = max(range(1, len(line) - 1), key=lambda i: away(line[i]))
    if away(line[index]) <= tolerance:
        return [line[0], line[-1]]
    return thin(line[: index + 1], tolerance)[:-1] + thin(line[index:], tolerance)


def build(route_id: str) -> None:
    definition = ROUTES[route_id]
    waypoints = definition["waypoints"]
    one_way = definition.get("one_way", False)
    projection = Projection(*waypoints[0])
    ground = IgnElevation() if definition["elevation"] == "ign" else TerrariumElevation()

    streets = overpass_streets(waypoints, definition.get("only"))
    closed = not (definition["out_and_back"] or one_way)
    path = without_dead_ends(resample(shortest_path(streets, projection, waypoints, definition.get("only"), definition.get("paved_tracks", False)), SPACING), not one_way)
    line = resample(rounded(rounded(path, closed), closed), SPACING)
    heights = heights_along(line, projection, ground, 8 if definition["elevation"] == "ign" else 40)
    loop = ridden_line(line, heights, definition["out_and_back"], one_way)
    xs, ys, zs, length = uniform(loop, not one_way)
    ys = gentle(ys, length / (len(xs) - 1 if one_way else len(xs)), STEEPEST, not one_way)
    path = list(zip(xs, zs, ys, strict=True))
    near_road = Nearby(path)

    corridor = [f"{lat:.5f},{lon:.5f}" for lat, lon in (projection.latlon(x, z) for x, z, _ in line[::40] + [line[-1]])]
    reach, wide = definition["feature_reach"], 900
    features = overpass_along(
        lambda points: (
            f'(way(around:{definition["building_reach"]},{points})["building"];'
            f'way(around:{reach},{points})["barrier"="wall"];node(around:{reach},{points})["natural"="tree"];);out geom;'
        ),
        corridor,
    )
    land = overpass_along(
        lambda points: (
            f'(way(around:{wide},{points})["landuse"];way(around:{wide},{points})["natural"];'
            f'way(around:{wide},{points})["leisure"="park"];relation(around:{wide},{points})["natural"="water"];'
            f'relation(around:{wide},{points})["landuse"];relation(around:{wide},{points})["natural"="wood"];'
            f'relation(around:{wide},{points})["leisure"="park"];);out geom;'
        ),
        corridor,
    )

    areas = []
    for element in land:
        kind = ground_kind(element.get("tags", {}))
        if kind:
            areas += [(kind, ring) for ring in rings_of(element, projection) if len(ring) > 3 and ring[0] == ring[-1]]
    areas.sort(key=lambda a: a[0] == "water")

    buildings, walls, trees = [], [], []
    random.seed(route_id)
    for element in features:
        tags = element.get("tags", {})
        if element["type"] == "node":
            x, z = projection.xz(element["lat"], element["lon"])
            trees.append([round(x), round(z), 1])
            continue
        points = rings_of(element, projection)[0]
        if "building" in tags and len(points) > 3:
            ring = thin(points, 1.2)[:-1]
            cx, cz = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
            if len(ring) < 3 or any(near_road.closest(x, z, 4.0)[1] for x, z in ring + [(cx, cz)]):
                continue
            try:
                height = float(str(tags.get("height", "")).removesuffix(" m"))
            except ValueError:
                levels = tags.get("building:levels", "")
                height = float(levels) * 3.2 + 1.5 if levels.replace(".", "").isdigit() else 6.0
            base = ground.at(*projection.latlon(cx, cz))
            buildings.append({"p": [round(v, 1) for p in ring for v in p], "h": round(min(height, 80.0), 1), "y": round(base, 1)})
        elif tags.get("barrier") == "wall" and len(points) > 1:
            walls.append({"p": [round(v, 1) for x, z in thin(points, 0.8) for v in (x, z, ground.at(*projection.latlon(x, z)))]})

    cover = Cover(areas, path, 2400.0)
    gap = definition.get("tree_gap", TREE_GAP)
    candidates = set()
    span = math.ceil(130 / gap)
    for x, z, _ in path[::4]:
        ci, cj = math.floor(x / gap), math.floor(z / gap)
        candidates.update((i, j) for i in range(ci - span, ci + span + 1) for j in range(cj - span, cj + span + 1))
    for i, j in sorted(candidates):
        x, z = i * gap + random.uniform(0, gap), j * gap + random.uniform(0, gap)
        kind = cover.at(x, z)
        if kind == GROUND["forest"]:
            trees.append([round(x), round(z), 0])
        elif kind == GROUND["scrub"] and random.random() < 0.25:
            trees.append([round(x), round(z), 2])
    if definition["elevation"] == "ign":
        for x, z, _ in path[::3]:
            for _ in range(5):
                px, pz = x + random.uniform(-70, 70), z + random.uniform(-70, 70)
                if cover.at(px, pz) is None:
                    trees.append([round(px), round(pz), random.choice((2, 2, 3))])
    trees = [t for t in trees if near_road.closest(t[0], t[1], 130.0)[1] is not None and near_road.closest(t[0], t[1], 6.0)[1] is None]
    trees = [[x, z, k, round(ground.at(*projection.latlon(x, z)), 1)] for x, z, k in trees]

    others = []
    own = Nearby([(x, z) for x, z, _ in line])
    for way in streets:
        width = ROAD_WIDTH.get(way.get("tags", {}).get("highway"))
        if not width or way["tags"].get("tunnel", "no") != "no":
            continue
        run: list = []
        for at in way["geometry"]:
            x, z = projection.xz(at["lat"], at["lon"])
            if own.closest(x, z, definition["feature_reach"])[1] and not own.closest(x, z, 5.0)[1]:
                run.append((x, z, ground.at(*projection.latlon(x, z))))
                continue
            if len(run) > 1:
                others.append({"w": width, "p": [round(v, 1) for p in run for v in p]})
            run = []
        if len(run) > 1:
            others.append({"w": width, "p": [round(v, 1) for p in run for v in p]})

    marks = []
    for mark in definition["landmarks"]:
        x, z = projection.xz(*mark["at"])
        marks.append({"kind": mark["kind"], "x": round(x, 1), "z": round(z, 1), "y": round(ground.at(*mark["at"]), 1)})

    start = round(loop[0][2], 1)
    document = {
        "length_m": round(length, 1),
        "x": [round(v, 2) for v in xs],
        "y": [round(v, 2) for v in ys],
        "z": [round(v, 2) for v in zs],
        "attribution": ["Map data © OpenStreetMap contributors (ODbL)", ground.CREDIT, *definition.get("credit", [])],
        "scenery": {
            "road": [round(v, 2) for point in (path if one_way else beside(line, heights, 0.0)) for v in point],
            "sea": definition["elevation"] == "ign",
            "terrain": terrain(near_road, path, projection, ground, cover, definition["elevation"] == "ign", definition.get("near_reach", NEAR_REACH), definition.get("near_tile", NEAR_TILE)),
            "buildings": buildings,
            "walls": walls,
            "trees": trees,
            "roads": others,
            "landmarks": marks,
        },
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    target = OUTPUT / f"{route_id}.json.gz"
    target.write_bytes(gzip.compress(json.dumps(document, separators=(",", ":")).encode(), mtime=0))
    ascent = sum(max(b - a, 0) for a, b in zip(ys, ys[1:], strict=False))
    print(
        f"{route_id}: {length / 1000:.2f} km {'one-way' if one_way else 'loop'}, {min(ys):.0f}-{max(ys):.0f} m, {ascent:.0f} m climbing, start {start} m, "
        f"{len(buildings)} buildings, {len(trees)} trees, {len(walls)} walls, {len(others)} side roads, "
        f"{len(document['scenery']['terrain']['tiles'])} terrain tiles, {target.stat().st_size / 1e6:.1f} MB"
    )


def main() -> None:
    sys.setrecursionlimit(10000)
    for route_id in sys.argv[1:] or ROUTES:
        build(route_id)


if __name__ == "__main__":
    main()
