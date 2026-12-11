# Roadmap

Progress against the specification is in [docs/STATUS.md](docs/STATUS.md). This file lists what is left to do.

## Open

- [ ] **Run the Wahoo control test on the KICKR SNAP.** `uv run leocycle probe --control --seconds 120` while pedalling; record responses and watts in `docs/hardware-poc.md`.
- [ ] **Add a Wahoo trainer adapter** once the test shows which commands the trainer obeys.
- [ ] **Confirm power and heart rate on real sensors, and run the probe on macOS.**
- [ ] **Work through `tests/hardware/README.md`.** Tune gradient smoothing and the ERG controller on the real trainer.
- [ ] **Measure performance on the Framework Laptop 12 and the MacBook M3.** Frame rate and memory over 30, 60 and 90 minutes (MVP-25, MVP-26).
- [ ] **Try Garmin login and upload with a real account** (MVP-23).
- [ ] **Import a FIT workout exported by Garmin Connect.** So far only files written with the FIT SDK are tested.
- [ ] **Bundle the backend into the desktop app** so it needs no separate install.
- [ ] **Keep the trainer safe when the backend is killed hard.** Check what the SNAP does when the connection drops.
- [ ] **Persist samples at the sensor's own rate** in addition to the 1 Hz record (spec 4.3).
- [ ] **More regions and scenery** with textures and levels of detail (spec phase 8).
