from __future__ import annotations

import os
import sys
from dataclasses import dataclass
from pathlib import Path


def default_data_dir() -> Path:
    override = os.environ.get("LEOCYCLE_DATA_DIR")
    if override:
        return Path(override).expanduser()
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "leocycle"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "leocycle"


def default_web_dir() -> Path:
    override = os.environ.get("LEOCYCLE_WEB_DIR")
    if override:
        return Path(override).expanduser()
    bundled = getattr(sys, "_MEIPASS", None)
    if bundled:
        return Path(bundled) / "web"
    return Path(__file__).resolve().parents[2] / "apps" / "web" / "dist"


@dataclass
class Config:
    data_dir: Path
    web_dir: Path
    host: str = "127.0.0.1"
    port: int = 3000
    simulate: bool = False
    extra_origins: tuple[str, ...] = ()

    @property
    def database_path(self) -> Path:
        return self.data_dir / "leocycle.sqlite3"

    @property
    def fit_dir(self) -> Path:
        return self.data_dir / "fit"

    @property
    def allowed_hosts(self) -> set[str]:
        names = {f"127.0.0.1:{self.port}", f"localhost:{self.port}"}
        names.update(origin.split("://", 1)[1] for origin in self.extra_origins)
        return names

    @property
    def allowed_origins(self) -> set[str]:
        return {f"http://127.0.0.1:{self.port}", f"http://localhost:{self.port}", *self.extra_origins}
