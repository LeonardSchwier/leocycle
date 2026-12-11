# Progress against the specification

Measured against [SPEC.md](SPEC.md). Date: 2026-12-11.

**Done** = implemented and shown by an automated test with simulated sensors or by a hardware record. **Unverified** = implemented, but the thing the criterion is about (real device, real account, target machine) has not been tried. **Open** = missing.

## MVP acceptance criteria (spec 22)

| ID | Criterion | State | Evidence or what is missing |
|---|---|---|---|
| MVP-01 | Starts on Fedora | Unverified | CI runs build and tests in a `fedora:43` container; not started on a real Fedora desktop |
| MVP-02 | Starts on macOS | Unverified | CI runs build and tests on `macos-latest`; not started on a real Mac |
| MVP-03 | KICKR SNAP connected | Unverified | no FTMS; the probe drove it with Wahoo's protocol, the app's adapter has not run on it; see [hardware-poc.md](hardware-poc.md) |
| MVP-04 | SRAM power meter delivers watts | Done | Quarq on real hardware, [hardware-poc.md](hardware-poc.md) |
| MVP-05 | Garmin HRM delivers heart rate | Unverified | packet tests only |
| MVP-06 | All three at once | Unverified | simulated only |
| MVP-07 | Trainer resistance controlled | Unverified | commands shown on the SNAP by the probe; not yet in a ride in the app |
| MVP-08 | Virtual speed computed | Done | `tests/unit/test_engine.py` |
| MVP-09 | Free ride | Done | `e2e/journey.spec.ts` |
| MVP-10 | First person | Done | `e2e/journey.spec.ts`, screenshot |
| MVP-11 | Third person | Done | `e2e/journey.spec.ts`, screenshot |
| MVP-12 | Live dashboard | Done | `e2e/journey.spec.ts` |
| MVP-13 | Activities stored locally | Done | `tests/integration/test_ride.py` |
| MVP-14 | FIT export | Done | decoded with the Garmin FIT SDK; not yet uploaded to Garmin Connect |
| MVP-15 | Workout editor | Done | `e2e/journey.spec.ts` |
| MVP-16 | ZWO import | Done | `tests/unit/test_workouts.py` |
| MVP-17 | ERG import | Done | `tests/unit/test_workouts.py` (also MRC) |
| MVP-18 | FIT workout import | Done | files written with the SDK; none from a Garmin device yet |
| MVP-19 | FTP adjustable | Done | past activities keep their FTP |
| MVP-20 | Offline operation | Done | no request leaves the machine (`e2e`); not tried with networking switched off |
| MVP-21 | No account needed | Done | |
| MVP-22 | Garmin optionally enabled | Unverified | tested against a stand-in client |
| MVP-23 | Garmin sync works | Unverified | needs a real account |
| MVP-24 | No GPS in FIT files | Done | checked on every export |
| MVP-25 | Framework performance | Open | not measured |
| MVP-26 | MacBook performance | Open | not measured |

**16 Done, 8 Unverified (hardware, account, platform), 2 Open.** By the spec's own definition (20) the MVP is not complete until the hardware works.

## Phases (spec 19)

| Phase | State |
|---|---|
| 0 Hardware proof of concept | Discovery run: SNAP has no FTMS, power meter connects. trainer obeys gradient and target power. **Heart rate not shown** |
| 1 Cycling engine | Done |
| 2 Live dashboard | Done |
| 3 First 3D world | Done in simulation; acceptance needs the real trainer |
| 4 Workout engine | Done in simulation |
| 5 Recording and FIT | Done |
| 6 Offline and desktop | Service worker and Tauri shell; launched on Linux (virtual display), not on macOS; backend installed separately |
| 7 Garmin | Built, never run against Garmin |
| 8 World expansion | Only reproducible random loops and chunk streaming |

## Other requirements, where they differ

| Spec | Difference |
|---|---|
| 3, 6.1 | The KICKR SNAP has no FTMS; it is driven with Wahoo's unpublished protocol |
| 4.3 | Sensor samples are stored once per second, not at the sensor's own rate |
| 9.6 | No image textures (vertex colours), sky is a gradient dome, no explicit level of detail |
| 10.3 | `invalid` exists in the model; malformed packets are dropped and show as unavailable |
| 12.3 | No IndexedDB |
| 16.4 | Three profiles and automatic render resolution; no automatic profile switching |
| 17.2 | A hard-killed backend cannot unload the trainer |
| 18.3 | Hardware checklist written, not executed |
| 18.5 | 90-minute workout covered in virtual time for the backend; browser memory only by a chunk-streaming test |
