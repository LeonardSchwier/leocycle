# Roadmap

Progress against the specification is in [docs/STATUS.md](docs/STATUS.md). This file lists what is left to do.

## Open

- [ ] **Ride in the app on the real trainer.** A free ride and an ERG workout on the KICKR SNAP; tune gradient smoothing and the ERG controller.
- [ ] **Connect a real heart rate strap.**
- [ ] **Work through `tests/hardware/README.md`** on the real devices.
- [ ] **Measure performance on the Framework Laptop 12.** `npm run measure -- --minutes 90 --headed` (MVP-25). It now measures the default Automatic graphics; also run `--quality balanced` and check that Automatic switches its post-processing off rather than dropping below 30 fps.
- [ ] **More realistic graphics.** Ambient occlusion that works with leaf cards, and a more detailed rider and bike.
- [ ] **Import a FIT workout exported by Garmin Connect.** So far only files written with the FIT SDK are tested.
- [ ] **Check what the KICKR SNAP does when the backend is killed hard.** leocycle sets it flat on the next connect.
- [ ] **Turn the recurring failure in "CI / web / Run npm run test:e2e" into a check.** `CI / web / Run npm run test:e2e` failed in 4 different pull requests or branches in the last 14 days. A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones. Failed runs: - https://github.com/LeonardSchwier/leocycle/actions/runs/49123006895/job/151108347458 - https://github.com/LeonardSchwier/leocycle/actions/runs/49003500075/job/150725533651 - https://github.com/LeonardSchwier/leocycle/actions/runs/48999117723/job/150711314880 - https://github.com/LeonardSchwier/leocycle/actions/runs/48975336285/job/150635389940 factory-key: c9584fd678
- [ ] **Turn the recurring failure in "CI / factory / Run LeonardSchwier/agentic-pdlc@v1" into a check.** `CI / factory / Run LeonardSchwier/agentic-pdlc@v1` failed in 3 different pull requests or branches in the last 14 days. A check that keeps failing means agents keep making the same mistake. Read the failed runs below, name the mistake, and remove it at the root, in this order of preference: change the design so the mistake cannot be written, add a lint rule or check with a message that names the fix, add a test. Then clean up every existing instance of the pattern, not only new ones. Failed runs: - https://github.com/LeonardSchwier/leocycle/actions/runs/50816663455/job/156828336979 - https://github.com/LeonardSchwier/leocycle/actions/runs/49299086685/job/151686258743 - https://github.com/LeonardSchwier/leocycle/actions/runs/49297046363/job/151679302047 factory-key: 7f8731d553
