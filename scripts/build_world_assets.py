import argparse
import json
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps" / "web" / "src" / "world" / "assets"
API = "https://api.polyhaven.com/files/"
SKY = "kloofendal_48d_partly_cloudy_puresky"
LOWEST = -10.0
TEXTURES = {
    "asphalt": ("asphalt_02", True),
    "grass": ("leafy_grass", False),
    "gravel": ("rocky_trail", False),
    "rock": ("rock_face_03", False),
    "plaster": ("white_stucco_02", False),
    "brick": ("red_brick", False),
    "tiles": ("clay_roof_tiles_02", False),
}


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


def linear(colour: np.ndarray) -> np.ndarray:
    return np.where(colour <= 0.04045, colour / 12.92, ((colour + 0.055) / 1.055) ** 2.4)


def cracks(colour: Image.Image) -> Image.Image:
    grey = np.asarray(colour.convert("L").filter(ImageFilter.GaussianBlur(2)), dtype=np.float64) / 255
    soft = np.asarray(colour.convert("L").filter(ImageFilter.GaussianBlur(14)), dtype=np.float64) / 255
    found = Image.fromarray(((soft - grey) > 0.045).astype(np.uint8) * 255)
    return found.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(3))


def without_cracks(colour: Image.Image, normal: Image.Image) -> tuple[Image.Image, Image.Image]:
    for shift in (colour.width * 3 // 20, colour.width * 11 // 20):
        mask = cracks(colour)
        moved = np.roll(np.asarray(colour), shift, axis=1)
        clear = np.asarray(cracks(Image.fromarray(moved)), dtype=np.float64) < 40
        mask = Image.fromarray((np.asarray(mask) * clear).astype(np.uint8))
        colour = Image.composite(Image.fromarray(moved), colour, mask)
        normal = Image.composite(Image.fromarray(np.roll(np.asarray(normal), shift, axis=1)), normal, mask)
    return colour, normal


def texture(name: str, asset: str, clean: bool, cache: Path, size: int) -> dict:
    found = files(asset, cache)
    maps = {}
    for key, part in (("Diffuse", "diff"), ("nor_gl", "nor_gl"), ("Rough", "rough")):
        url = found[key]["1k"]["jpg"]["url"]
        maps[part] = Image.open(fetch(url, cache / f"{asset}_{part}_1k.jpg")).resize((size, size), Image.Resampling.LANCZOS)
    colour, normal = maps["diff"].convert("RGB"), maps["nor_gl"].convert("RGB")
    if clean:
        colour, normal = without_cracks(colour, normal)
    packed = np.asarray(normal).copy()
    packed[..., 2] = np.asarray(maps["rough"].convert("L"))
    colour.save(OUT / f"{name}-colour.webp", "WEBP", quality=80, method=6)
    Image.fromarray(packed).save(OUT / f"{name}-surface.webp", "WEBP", quality=85, method=6)
    mean = linear(np.asarray(colour, dtype=np.float64) / 255).reshape(-1, 3).mean(axis=0)
    return {"mean": [round(float(v), 4) for v in mean]}


def main() -> None:
    parser = argparse.ArgumentParser(description="Download the CC0 sky, ground and building textures from Poly Haven and write the bundled pictures.")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "leocycle-world-assets")
    parser.add_argument("--width", type=int, default=4096)
    parser.add_argument("--size", type=int, default=1024)
    arguments = parser.parse_args()
    arguments.cache.mkdir(parents=True, exist_ok=True)
    report = {"sky": sky(arguments.cache, arguments.width)}
    for name, (asset, clean) in TEXTURES.items():
        report[name] = texture(name, asset, clean, arguments.cache, arguments.size)
    print(json.dumps(report))


if __name__ == "__main__":
    main()
