from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from leocycle.database.db import Database
from leocycle.gamification.progress import Progress
from leocycle.i18n import LANGUAGES, set_language
from leocycle.workouts.library import builtin_workouts
from leocycle.workouts.model import present
from leocycle.world import routes as world

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "apps" / "web" / "dist-demo" / "data"
MAP_LICENSE = Path(world.__file__).parent / "data" / "LICENSE.md"
GEOMETRY_KEYS = ("seed", "real", "lane", "attribution", "spacing_m", "x", "y", "z", "biomes")


def write(path: Path, document: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def export(out: Path) -> None:
    shutil.rmtree(out, ignore_errors=True)
    empty = Database(":memory:")
    for language in LANGUAGES:
        set_language(language)
        write(out / f"routes.{language}.json", {"regions": world.regions(), "routes": world.list_routes()})
        write(out / f"progress.{language}.json", Progress(empty).summary())
        write(out / f"workouts.{language}.json", {"workouts": [present(w) for w in builtin_workouts()]})
    for spec in world.REAL + world.HANDBUILT:
        route = world.load_route(spec.id)
        detail = route.detail()
        write(out / "routes" / f"{spec.id}.json", {key: detail[key] for key in GEOMETRY_KEYS})
        if route.scenery is not None:
            write(out / "scenery" / f"{spec.id}.json", {**route.scenery, "theme": spec.region})
    empty.close()
    shutil.copyfile(MAP_LICENSE, out / "LICENSE.md")


if __name__ == "__main__":
    export(Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT)
