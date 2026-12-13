# Roadmap

Progress against the specification is in [docs/STATUS.md](docs/STATUS.md). This file lists what is left to do.

## Open

- [ ] **Ride in the app on the real trainer.** A free ride and an ERG workout on the KICKR SNAP; tune gradient smoothing and the ERG controller.
- [ ] **Connect a real heart rate strap.**
- [ ] **Work through `tests/hardware/README.md`** on the real devices.
- [ ] **Measure performance on the Framework Laptop 12.** `npm run measure -- --minutes 90 --headed` (MVP-25). It now measures the default Automatic graphics; also run `--quality balanced` and check that Automatic switches its post-processing off rather than dropping below 30 fps.
- [ ] **More realistic graphics.** Textured buildings, ambient occlusion that works with leaf cards, denser grass near the road, and a more detailed rider and bike.
- [ ] **Import a FIT workout exported by Garmin Connect.** So far only files written with the FIT SDK are tested.
- [ ] **Check what the KICKR SNAP does when the backend is killed hard.** leocycle sets it flat on the next connect.
