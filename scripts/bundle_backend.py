import shutil
import sys
from pathlib import Path

import PyInstaller.__main__

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "apps" / "desktop" / "src-tauri" / "backend"
NAME = "leocycle-backend"


def main() -> None:
    web = ROOT / "apps" / "web" / "dist"
    if not (web / "index.html").is_file():
        sys.exit("build the web app first: npm run build")
    work = ROOT / "dist" / "backend"
    PyInstaller.__main__.run([
        str(ROOT / "scripts" / "backend_entry.py"),
        "--name", NAME,
        "--onedir",
        "--noconfirm",
        "--distpath", str(work / "out"),
        "--workpath", str(work / "work"),
        "--specpath", str(work),
        "--add-data", f"{web}:web",
        "--add-data", f"{ROOT / 'backend' / 'leocycle' / 'world' / 'data'}:leocycle/world/data",
        "--collect-submodules", "uvicorn",
        "--collect-submodules", "bleak",
        "--collect-submodules", "keyring.backends",
        "--copy-metadata", "keyring",
        "--collect-all", "garmin_fit_sdk",
    ])
    shutil.rmtree(OUTPUT, ignore_errors=True)
    shutil.copytree(work / "out" / NAME, OUTPUT, symlinks=True)
    print(f"backend bundled in {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
