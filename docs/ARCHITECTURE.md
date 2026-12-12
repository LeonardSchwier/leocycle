# Architecture

```
Browser or Tauri window          apps/web (React, Three.js)
        │ REST + WebSocket on 127.0.0.1
Local backend (FastAPI)          backend/leocycle/api, security
        ├── ride/                one ride: ties engine, devices, workout and recording together
        ├── cycling_engine/      physics, gradient control, ERG controllers, statistics (pure)
        ├── world/               routes: geometry and elevation (pure)
        ├── workouts/            model, ZWO/ERG/FIT import, executor (pure)
        ├── devices/             adapters: Bleak (FTMS or Wahoo trainer, power, heart rate) and simulated
        ├── fit/  garmin/        export and optional upload
        └── database/            SQLite
```

`cycling_engine`, `world` and `workouts` import nothing from Bluetooth, the web framework or the frontend. The spec's `packages/` and `assets/` trees are folded into these modules: routes are code, and all scenery is generated at run time.

## Loops and rates

| What | Rate |
|---|---|
| Physics | 30 per second |
| Telemetry to the browser | 8 per second |
| Recording | 1 per second of ride time |
| Gradient command | at most 1 per second, only on a change of 0.2 % or more |
| ERG command | every 2 seconds |
| Rendering | display rate; below the target frame rate the post-processing goes first, then the resolution, then shadows and scenery |

## Decisions

- **The backend owns the ride.** A reload or closed tab changes nothing; after 30 s without any client the ride pauses.
- **Routes are served by the backend**, so the gradient the trainer gets and the road you see come from one source.
- **Security.** Binds to 127.0.0.1 only. `Host` and `Origin` are checked, every API call needs a per-start token that only the app's own origin can read, and the page has a `default-src 'self'` policy. Other programs running as the same user are outside this boundary.
- **Settings live in SQLite**, not IndexedDB (spec 12.3 recommends both; one store is enough).
- **Simulated sensors** exist only with `--simulate`. Their rides are named "(Simulation)", their values are stored as `estimated`, and they are never uploaded.
- **Losses.** Trainer lost: the ride pauses. Power meter lost: warning, no power, never the trainer's value. Heart rate lost: the ride goes on.
