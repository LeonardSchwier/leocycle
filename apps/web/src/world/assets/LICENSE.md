# Pictures in this folder

All pictures here come from [Poly Haven](https://polyhaven.com) and are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). No credit is required; we give it anyway.

| File | Source | Authors | Changes |
|---|---|---|---|
| `sky.webp` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), 4k HDR | Greg Zaal, Jarod Guest | upper hemisphere down to 10° below the horizon, scaled so the brightest clouds are white, 4096 × 1136 WebP |

`uv run --with numpy --with pillow python scripts/build_world_assets.py` downloads the originals and writes these files again. It prints the sun direction it found in the sky, which `apps/web/src/world/sky.ts` uses for the sunlight.
