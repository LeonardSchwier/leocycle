import argparse
import json
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps" / "web" / "src" / "world" / "assets"
API = "https://api.polyhaven.com/files/"
SKY = "kloofendal_48d_partly_cloudy_puresky"
LOWEST = -10.0


def fetch(url: str, target: Path) -> Path:
    if not target.exists():
        request = urllib.request.Request(url, headers={"User-Agent": "leocycle-asset-build"})
        with urllib.request.urlopen(request) as response:
            target.write_bytes(response.read())
    return target


def files(asset: str, cache: Path) -> dict:
    return json.loads(fetch(API + asset, cache / f"{asset}.json").read_text())


def read_hdr(path: Path) -> np.ndarray:
    data = path.read_bytes()
    position = 0
    while True:
        end = data.index(b"\n", position)
        line = data[position:end]
        position = end + 1
        if line.startswith((b"-Y", b"+Y")):
            parts = line.split()
            height, width = int(parts[1]), int(parts[3])
            break
    buffer = np.frombuffer(data, dtype=np.uint8, offset=position)
    pixels = np.zeros((height, width, 4), dtype=np.uint8)
    cursor = 0
    for y in range(height):
        cursor += 4
        for channel in range(4):
            x = 0
            row = pixels[y, :, channel]
            while x < width:
                count = int(buffer[cursor])
                cursor += 1
                if count > 128:
                    count -= 128
                    row[x : x + count] = buffer[cursor]
                    cursor += 1
                else:
                    row[x : x + count] = buffer[cursor : cursor + count]
                    cursor += count
                x += count
    exponent = pixels[..., 3].astype(np.int32)
    scale = np.where(exponent > 0, np.ldexp(1.0, exponent - 136), 0.0)
    return pixels[..., :3].astype(np.float64) * scale[..., None]


def sky(cache: Path, width: int) -> dict:
    url = files(SKY, cache)["hdri"]["4k"]["hdr"]["url"]
    image = read_hdr(fetch(url, cache / f"{SKY}_4k.hdr"))
    height = image.shape[0]
    luminance = image @ np.array([0.2126, 0.7152, 0.0722])
    row, column = np.unravel_index(np.argmax(luminance), luminance.shape)
    azimuth = ((column + 0.5) / image.shape[1] - 0.5) * 2 * np.pi
    elevation = (0.5 - (row + 0.5) / height) * np.pi
    rows = (0.5 - (np.arange(height) + 0.5) / height) * np.pi
    disc = luminance > luminance.max() * 0.02
    clear = image.copy()
    clear[disc] = np.nan
    upper = rows > 0
    reference = float(np.nanpercentile(clear[upper][..., 1], 99.5))
    band = (rows > np.radians(0.5)) & (rows < np.radians(4))
    horizon = np.nanmean(clear[band], axis=(0, 1)) / reference
    kept = np.clip(image[rows > np.radians(LOWEST)] / reference, 0, 1)
    picture = Image.fromarray((np.power(kept, 1 / 2.2) * 255 + 0.5).astype(np.uint8))
    picture = picture.resize((width, int(round(width / 360 * (90 - LOWEST) / 8) * 8)), Image.Resampling.LANCZOS)
    picture.save(OUT / "sky.webp", "WEBP", quality=82, method=6)
    sun = [np.cos(elevation) * np.cos(azimuth), np.sin(elevation), np.cos(elevation) * np.sin(azimuth)]
    return {"sun": [round(float(v), 4) for v in sun], "horizon": [round(float(v), 4) for v in horizon]}


def main() -> None:
    parser = argparse.ArgumentParser(description="Download the CC0 sky from Poly Haven and write the bundled picture.")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "leocycle-world-assets")
    parser.add_argument("--width", type=int, default=4096)
    arguments = parser.parse_args()
    arguments.cache.mkdir(parents=True, exist_ok=True)
    print(json.dumps({"sky": sky(arguments.cache, arguments.width)}))


if __name__ == "__main__":
    main()
