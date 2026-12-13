# Pictures in this folder

All pictures here come from [Poly Haven](https://polyhaven.com) and are dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). No credit is required; we give it anyway.

| File | Source | Authors | Changes |
|---|---|---|---|
| `sky.webp` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), 4k HDR | Greg Zaal, Jarod Guest | upper hemisphere down to 10° below the horizon, scaled so the brightest clouds are white, 4096 × 1136 WebP |
| `asphalt-colour.webp`, `asphalt-surface.webp` | [Asphalt 02](https://polyhaven.com/a/asphalt_02), 1k | Rob Tuytel | cracks filled with neighbouring asphalt |
| `grass-colour.webp`, `grass-surface.webp` | [Leafy Grass](https://polyhaven.com/a/leafy_grass), 1k | Charlotte Baglioni | |
| `gravel-colour.webp`, `gravel-surface.webp` | [Rocky Trail](https://polyhaven.com/a/rocky_trail), 1k | Amal Kumar | |
| `rock-colour.webp`, `rock-surface.webp` | [Rock Face 03](https://polyhaven.com/a/rock_face_03), 1k | Dario Barresi, Rico Cilliers | |
| `plaster-colour.webp`, `plaster-surface.webp` | [White Stucco 02](https://polyhaven.com/a/white_stucco_02), 1k | Dimitrios Savva | |
| `brick-colour.webp`, `brick-surface.webp` | [Red Brick](https://polyhaven.com/a/red_brick), 1k | Rob Tuytel | |
| `tiles-colour.webp`, `tiles-surface.webp` | [Clay Roof Tiles 02](https://polyhaven.com/a/clay_roof_tiles_02), 1k | Amal Kumar | |

Each `*-colour.webp` is the colour map (WebP quality 80). Each `*-surface.webp` packs the OpenGL normal map into red and green and the roughness map into blue (WebP quality 85). Together the sixteen files are about 4.1 MB.

`uv run --with numpy --with pillow python scripts/build_world_assets.py` downloads the originals and writes these files again. It prints the sun direction it found in the sky, which `apps/web/src/world/sky.ts` uses for the sunlight, and the mean linear colour of each ground and building picture, which `apps/web/src/world/materials.ts` uses to tint the pictures to the colours of each region.
