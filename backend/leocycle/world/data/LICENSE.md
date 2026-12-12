# Map data in this folder

The `*.json.gz` files are databases derived from [OpenStreetMap](https://www.openstreetmap.org/copyright) data, © OpenStreetMap contributors. They are made available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not under the MIT license of the code.

Elevation:

- `sa-calobra`, `esporles`, `genova`: MDT05, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) scne.es
- `berlin-mitte`, `erkner`, `hamburg-classic`, `kesselberg`, `muenchen-starnberg`, `roth`: [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) (Mapzen, AWS Open Data); SRTM courtesy of the U.S. Geological Survey; EU-DEM produced using Copernicus data and information funded by the European Union
- `transalp-1` to `transalp-4`: the same Terrain Tiles (with EU-DEM for Italy). Where the stages touch Austria (`transalp-1`, `transalp-2`) the tiles contain Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich, [CC BY 3.0 AT](https://creativecommons.org/licenses/by/3.0/at/), which is credited in those two files

`scripts/build_route.py` rebuilds them.
