<p align="center"><img src="assets/icons/leocycle.svg" alt="leocycle app icon: a white road bike above a road on a glossy orange rounded tile" width="96" height="96"></p>

# leocycle

A local, offline-first 3D indoor cycling simulator for Linux: your power meter drives the virtual speed, the road profile drives the smart trainer. No account, no cloud, no multiplayer. Levels, achievements and climb bests are optional and off by default.

**[Try the demo in your browser](https://leonardschwier.github.io/leocycle/)**. The demo uses simulated sensors and cannot talk to a trainer; nothing leaves your browser. To ride with real sensors, install leocycle. Build it yourself with `npm run build:demo`, preview with `npm run preview:demo`.

<p align="center"><a href="assets/demo/leocycle-demo.mp4"><img src="assets/demo/leocycle-demo.webp" alt="Demo: rides on Mallorca, in Brandenburg, Berlin and Bavaria, first and third person, a workout in ERG mode, the workout library, a finished activity and the dashboard" width="760"></a><br><sub>One minute with simulated sensors. Click for the <a href="assets/demo/leocycle-demo.mp4">full-size video</a>.</sub></p>

<p align="center"><img src="assets/screenshots/welcome.jpg" alt="Welcome screen: a rider in an orange jersey pedals past an alpine meadow below snowy peaks, above the first-start form" width="760"></p>

<p align="center"><img src="assets/screenshots/ride-third.jpg" alt="Third-person ride from Munich towards Lake Starnberg through mixed forest of spruce, pine and broadleaf trees, with live power, heart rate, speed, cadence, gradient, distance and time" width="760"></p>

<table>
<tr>
<td width="50%"><img src="assets/screenshots/ride-first.jpg" alt="First-person view with handlebar and bike computer on the road up to Sa Calobra"><br><sub>First person</sub></td>
<td width="50%"><img src="assets/screenshots/ride-workout.jpg" alt="Workout panel with target watts, actual watts, interval countdown and the next step, on a road past brick and plaster houses at Erkner"><br><sub>Workout in ERG mode</sub></td>
</tr>
<tr>
<td width="50%"><img src="assets/screenshots/ride-mallorca.jpg" alt="Riding between dry hills with olive trees and stone walls near Esporles"><br><sub>Mallorca</sub></td>
<td width="50%"><img src="assets/screenshots/ride-berlin.jpg" alt="Riding a tree-lined avenue in Berlin"><br><sub>Berlin</sub></td>
</tr>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/dashboard-dark.png"><img src="assets/screenshots/dashboard-light.png" alt="Dashboard with totals, recent activities and sensor status"></picture><br><sub>Dashboard</sub></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/workouts-dark.png"><img src="assets/screenshots/workouts-light.png" alt="Workout library with interval profiles and import button"></picture><br><sub>Workouts</sub></td>
</tr>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/world-dark.png"><img src="assets/screenshots/world-light.png" alt="Route selection with elevation profiles and a map"></picture><br><sub>World and routes</sub></td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/activity-dark.png"><img src="assets/screenshots/activity-light.png" alt="Activity detail with figures and power, heart rate and elevation charts"></picture><br><sub>Activity detail</sub></td>
</tr>
</table>

Video and pictures come from the running app with **simulated sensors** and are regenerated with `npm run demo` and `npm run screenshots`. The interface is in English by default and can be switched to German in the settings.

Documentation: [specification](docs/SPEC.md) · [progress against the specification](docs/STATUS.md) · [architecture](docs/ARCHITECTURE.md) · [hardware proof of concept](docs/hardware-poc.md) · [roadmap](ROADMAP.md)

> **Early on real hardware.** A KICKR SNAP without FTMS obeyed gradient and target power from `leocycle probe`, and a Quarq power meter delivered watts. A whole ride in the app and a heart rate strap are untested. See [hardware proof of concept](docs/hardware-poc.md).

## Features

- Free ride on real roads built from map and elevation data: **Sa Calobra**, **Esporles** and **Génova** on Mallorca, **Berlin** around the Brandenburg Gate, a **middle distance** course at Erkner, a **long distance** lap around Roth and Hilpoltstein, the **Hamburg City Classic** from the city centre into the countryside, **Munich to Lake Starnberg** and the **Kesselberg** loop from Kochel over the Walchensee and the Jachenau, and the four one-way stages of the **Transalp** from Munich over the Achenpass and the Brenner to Riva del Garda, each with the look of its region
- Five invented routes and reproducible random loops; first and third person, automatic steering, smooth U-turns at the ends of out-and-back routes
- A photographed sky that also lights the scene, textured asphalt, grass, gravel and rock, varied trees with an understory, spruces with drooping branches, weathered houses with sills, gutters and downpipes in regional styles (Alpine chalets, Franconian half-timbering), a dense grass verge, guard rails, delineator posts and street lamps along the road, soft contact shading, crisp shadows and a supersampled, sharpened picture, and haze in the distance; a rider whose position follows speed and gradient, from upright on climbs to a tuck when fast and out of the saddle on steep ramps; all bundled for offline use; graphics quality Automatic (default), Low, Balanced or High
- Physics from power, weight, gradient, rolling and air resistance; smoothed, rate-limited gradient commands to the trainer
- Workouts: editor, ZWO, ERG/MRC and FIT workout import, eighteen built in, ERG mode regulated by the external power meter
- Recording once per second to SQLite, recovery after a crash, FIT activity export checked with the Garmin FIT SDK, never any GPS data
- Optional, unofficial Garmin Connect upload; session kept in the system keyring
- FTP estimate after the built-in ramp test or 20-minute test, from measured power only; you confirm before it is used, and the last FTP changes are listed in the settings
- Optional levels, achievements and personal bests on real climbs, switched on in the settings (off by default, local only, simulated rides earn nothing)

## Run it

Needs [uv](https://docs.astral.sh/uv/), Node 22 or newer, and on Linux a running BlueZ (`sudo systemctl enable --now bluetooth`).

```sh
git clone https://github.com/LeonardSchwier/leocycle.git && cd leocycle
npm ci && npm run build
uv sync
uv run leocycle                 # http://localhost:3000
uv run leocycle --simulate      # the same with simulated sensors
uv run leocycle probe           # scan, list Bluetooth services, show live values for 60 s
uv run leocycle probe --control # also send 0/3/6 % gradient to the trainer
```

Choose **Full screen** during setup or in the navigation. During a ride, press **F** or use the full screen button beside the camera control. Press **Esc** to return to the window.

Data lives in `~/.local/share/leocycle`. After `npm ci` and `uv sync` nothing needs the internet except Garmin, if you enable it.

### Desktop window (Tauri)

```sh
uv tool install --editable .    # puts `leocycle` on the PATH
npm run desktop                 # or: npm run desktop:build
```

`npm run desktop:build` packs the backend into the app, so the installed package (rpm, deb) needs neither uv nor Python. The window starts the backend and stops it again. `npm run desktop` uses the `leocycle` on your PATH; set `LEOCYCLE_BIN` to use another one. Building needs Rust and, on Fedora, `webkit2gtk4.1-devel`. Build the packages for your own use only: they contain Garmin's FIT SDK, whose licence does not allow passing it on.

### Riding on an 8 GB laptop

Leave **Graphics quality** on **Automatic**. On integrated Intel graphics, LeoCycle starts in Low at 75% of the window width and height, with fewer trees, a shorter view distance and no shadow maps or post-processing; soft blots of shade under the rider and the trees stand in for the shadows. The setup scene also reduces detail. If the browser hides hardware information and the ride feels slow, select **Low** in Settings.

### Measure performance

```sh
npm run measure -- --minutes 30 --headed    # also --quality auto|low|balanced|high
```

A simulated ride in a real browser; frame rate and memory per minute are written to `measurements/`. The browser comes from `npx playwright install chromium`.

## Develop

```sh
uv run pytest && uv run ruff check backend tests scripts && uv run mypy
npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e && npm run build:demo && npm run test:demo
```

The repository follows [agentic-pdlc](https://github.com/LeonardSchwier/agentic-pdlc): see [AGENTS.md](AGENTS.md).

## License

The code is [MIT](LICENSE). The map data of the real routes is a separate database under the ODbL, with terrain from public elevation models: see [backend/leocycle/world/data](backend/leocycle/world/data/LICENSE.md). `uv run python scripts/build_route.py` rebuilds it. The sky and ground pictures are CC0 from Poly Haven: see [apps/web/src/world/assets](apps/web/src/world/assets/LICENSE.md).
