# Progress against the specification

Measured against [SPEC.md](SPEC.md). Date: 2026-12-11.

**Done** = implemented and shown by an automated test with simulated sensors or by a hardware record. **Unverified** = implemented, but the thing the criterion is about (real device, real account, target machine) has not been tried. **Open** = missing. **Dropped** = taken out of scope by the owner.

## MVP acceptance criteria (spec 22)

| ID | Criterion | State | Evidence or what is missing |
|---|---|---|---|
| MVP-01 | Starts on Fedora | Done | owner ran the app on Fedora (2026-12-11), [hardware-poc.md](hardware-poc.md) |
| MVP-02 | Starts on macOS | Dropped | owner decision (2026-12-11): no macOS version; Linux only |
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
| MVP-14 | FIT export | Done | decoded with the Garmin FIT SDK; upload to Garmin Connect confirmed, [hardware-poc.md](hardware-poc.md) |
| MVP-15 | Workout editor | Done | `e2e/journey.spec.ts` |
| MVP-16 | ZWO import | Done | `tests/unit/test_workouts.py` |
| MVP-17 | ERG import | Done | `tests/unit/test_workouts.py` (also MRC) |
| MVP-18 | FIT workout import | Done | files written with the SDK; none from a Garmin device yet |
| MVP-19 | FTP adjustable | Done | past activities keep their FTP |
| MVP-20 | Offline operation | Done | no request leaves the machine (`e2e`); not tried with networking switched off |
| MVP-21 | No account needed | Done | |
| MVP-22 | Garmin optionally enabled | Done | owner connected a real account on Fedora (2026-12-11) |
| MVP-23 | Garmin sync works | Done | owner confirmed an upload with a real account (2026-12-11), [hardware-poc.md](hardware-poc.md) |
| MVP-24 | No GPS in FIT files | Done | checked on every export |
| MVP-25 | Framework performance | Open | not measured |
| MVP-26 | MacBook performance | Dropped | owner decision (2026-12-11): no macOS version |

**19 Done, 4 Unverified (hardware), 1 Open, 2 Dropped.** By the spec's own definition (20) the MVP is not complete until the hardware works.

## Phases (spec 19)

| Phase | State |
|---|---|
| 0 Hardware proof of concept | Discovery run: SNAP has no FTMS, power meter connects. trainer obeys gradient and target power. **Heart rate not shown** |
| 1 Cycling engine | Done |
| 2 Live dashboard | Done |
| 3 First 3D world | Done in simulation; acceptance needs the real trainer |
| 4 Workout engine | Done in simulation |
| 5 Recording and FIT | Done |
| 6 Offline and desktop | Service worker and Tauri app with the backend inside; CI builds it on Linux and runs the packed backend |
| 7 Garmin | Done: login and upload confirmed on a real account |
| 8 World expansion | thirteen real-road routes on Mallorca, in Berlin, Hamburg, Brandenburg, Bavaria, Franconia, Tyrol and at Lake Garda, including one-way stages that end at a finish from map and elevation data, a look per region, a modelled rider, bike and trees, three invented regions with five routes, random loops, textures, simpler trees far away. On out-and-back routes (Sa Calobra, Munich to Starnberg) the rider turns round at each end in a U-turn: a short swing outwards, then an arc of about 2 m radius back onto the other lane, drawn at about half speed at the apex (distance and speed of the ride are unchanged), leaning into the turn, with the third-person camera swinging round behind; the rider also leans into ordinary bends (`tests/web/world.test.ts`) |

## Other requirements, where they differ

| Spec | Difference |
|---|---|
| 3, 6.1 | The KICKR SNAP has no FTMS; it is driven with Wahoo's unpublished protocol |
| 9.6 | Road and ground use CC0 photographed textures from Poly Haven with normal and roughness maps: asphalt with darker, smoother wheel tracks and damp patches, grass, gravel and rock (on steep slopes from three directions so it does not stretch), and rippled water that reflects the sky; each region keeps its own colours by tinting the pictures. Tree crowns are built from leaf and needle cards cut out of a leaf picture that the app paints itself at start (`apps/web/src/world/leaves.ts`, no image file), lit softly from inside the crown and brighter against the sun; far trees use fewer, larger cards. Trunks flare at the root, are darker low down and on one side, and show bark furrows; near broadleaf trees and pines have more crown clumps and limbs running from the trunk into the crown. The common trees (pine, spruce, broadleaf, olive, Scots pine) come in two crown shapes except on Low; each tree has its own height-to-width ratio, a slight lean and a shade between yellow-green and blue-green that changes in patches over tens of metres. Except on Low, forests get an understory: a bush beside about half of the trees and a young tree beside about a third. The meadow on real routes has wider clumps (except on Low) and lusher and drier patches the same way. On Low, which draws without multisampling, the edges of the leaf cards are blended instead of cut off, so they do not sparkle and the page behind the canvas does not show through. Grass blades are curved and darker at the root. The rider sits like a road racer on the hoods: a flat back at about 37 degrees, shoulders with shoulder blades and a sloping neck line, slightly bent elbows, the head forward under a low helmet, and a jersey with three back pockets and creases at the waist. The shoulders rock a little with each pedal stroke and the feet tilt through the stroke, both following the cadence. The riding position follows the ride: upright on climbs and at low speed, a low tuck with flat forearms when fast or going downhill, and out of the saddle from about 9 % (back into the saddle below 7 %) or on hard efforts at low speed, with the hips forward, straighter arms and the bike swaying under the rider; positions blend over about a second (`tests/web/posture.test.ts`). The pedalling speed stays the measured cadence. The rider's kit is soft fabric with a fine knit and a sheen, the helmet and frame have a clear coat, the carbon parts a woven surface and the bar tape a wrap; the tyres have tan sidewalls, the wheels 24 spokes, and the bike computer a lit screen. On real routes a meadow of crossed grass cards (blades painted by the app at start, no image file) covers grassy land up to about 30 m from the road; it thins out on fields, in towns and in forests and fades away about 60 m from the camera. Buildings use CC0 photographed plaster, brick and clay roof tiles from Poly Haven with normal and roughness maps, tinted to the colours of each region, and their windows reflect the sky. Except on Low, windows of houses lower than 14 m have stone sills, a shadowed reveal, a transom bar and, on plaster, a lintel; plaster houses have a band between floors, and all buildings a cornice and a plinth ledge; pitched roofs have eaves with a fascia, gutters, downpipes at the corners and a ridge cap. Walls are darker near the ground and under the eaves, with rain streaks running down and faded patches; roof tiles carry patches of moss. Some windows show curtains, and the glass varies in brightness from window to window; the far mountains are drawn without photographs. The welcome screen behind the first-start form uses the same sky, light, haze, mountains, ground and trees as the ride. Without a graphics card (a software renderer such as SwiftShader or llvmpipe) the ride uses Low graphics and the welcome scene leaves out shadows and fine ground detail. There the ride lights the scene only from the photographed sky and draws its first picture once that light is ready, instead of first lighting it from a drawn sky and then again from the photograph; on two CPU cores this takes the start of a Sa Calobra ride from about 13 to about 5 seconds until the 3D view appears. Graphics quality has four settings: **Automatic** (the default for new profiles: sharper shadows and more scenery than Balanced; it steps down to hold 30 fps, first the resolution, then shadows and scenery), Low, Balanced and High. High adds bloom around the sun and a slight warm grade; below its target frame rate it switches that off first. A light vignette at the screen edges costs nothing (it is drawn by the page, not the 3D view). Frame times so far come from a desktop RTX 4090 only (see the pull requests of December 2026); the Framework Laptop 12 is still unmeasured (MVP-25). The sky is a photographed CC0 sky from Poly Haven (`apps/web/src/world/assets/LICENSE.md`); the sunlight comes from the sun's position in that picture, and the sky also lights the scene (image-based lighting). Distant terrain fades into the colour of the horizon, thinner upwards and brighter towards the sun. From about 20 m away the ground gets relief from the rock picture at 43 m and 150 m scale, stronger on steep slopes, so the coarse map terrain far from the road shows gullies and ridges (not on Low) |
| 12.3 | No IndexedDB |
| 9.x | Sa Calobra follows OpenStreetMap roads and the IGN 5 m height model. Gradients are smoothed and capped near 12 %; the model puts the top at 723 m, OpenStreetMap tags the pass 682 m. Not ridden on a trainer |
| 9.x | The other real routes follow OpenStreetMap roads, with heights from MDT05 (Mallorca) or Terrain Tiles (Germany). Tree positions, house looks and colours are invented. The Kesselberg loop (Kochel, Kesselbergstraße, Walchensee, Jachenau, Lenggries, Bad Tölz, Benediktbeuern) is built the same way. The Erkner and Roth laps and the Hamburg City Classic are rebuilt from published course descriptions and are not the official courses. None ridden on a trainer Where the ridden line was smoothed more than the drawn road (steep ramps on Sa Calobra, Genova and the Kesselberg, up to 4.5 m), the asphalt now takes the height of the ridden line, so it is no longer buried under the ground; where the route passes over itself, each level keeps its own height. |
| 9.x | The four Transalp stages (Munich to Jenbach, Jenbach to Sterzing, Sterzing to Bolzano, Bolzano to Riva del Garda) are one-way routes rebuilt from OpenStreetMap roads and signed paved cycle paths; heights come from Terrain Tiles (EU-DEM, and the Austrian model where a stage crosses Austria), smoothed and capped near 12 %. The stages run on ordinary roads and are not official course data; stage 1 is about 122 km because the road from Munich is longer than the straight line. Tree positions, house looks and colours are invented. At the finish the ride stops advancing and offers to end the ride (`tests/integration/test_one_way.py`, `tests/unit/test_routes.py`, `tests/web/world.test.ts`, `tests/web/course.test.ts`). None ridden on a trainer |
| 3.2, 3.2a | Optional gamification added to the specification: XP and levels, eight achievements and best times on three real climbs, found from the route elevation profile; deleting a ride removes what it earned, off by default. Derived from recorded rides with real sensors; rides with simulated sensors earn nothing. Done: `tests/unit/test_gamification_rules.py`, `tests/integration/test_gamification_ride.py`, `tests/web/progress.test.ts`, toggle in `e2e/journey.spec.ts` |
| 3.2, 8 | FTP estimate from the two built-in test workouts: 75 % of the best minute of the ramp test (at least ten steps), 95 % of the 20-minute effort. Only measured power meter values with quality ok count, at least 95 % of the window; rides with simulated sensors get no suggestion and the page says why. The rider confirms with "Use as my FTP"; the last five FTP changes are listed under the FTP field. Done in simulation with synthetic records: `tests/unit/test_ftp_estimate.py`, `tests/integration/test_ftp_api.py`, `tests/web/ftp.test.ts`, simulated ramp and manual change in `e2e/journey.spec.ts`; not yet ridden with a real power meter |
| 17.2 | A hard-killed backend cannot unload the trainer; it is set flat as soon as it connects again |
| 18.3 | Hardware checklist written, not executed |
| 18.5 | 90-minute workout covered in virtual time for the backend. Browser: `npm run measure -- --minutes 90` (2026-12-11, headless desktop PC, not a target laptop, simulated ride) held 60 fps, JS heap at most 34 MB, backend 72 MB |
| - | Browser demo | Done: `npm run build:demo` builds the same interface against an in-browser backend with simulated sensors, served at `https://leonardschwier.github.io/leocycle/` by `.github/workflows/pages.yml`. Physics, ERG and workout code is ported to TypeScript and compared with the Python values in `tests/web/demo-engine.test.ts`; the ride lifecycle and storage are covered by `tests/web/demo-backend.test.ts` and `e2e-demo/demo.spec.ts` (`npm run test:demo`). Not in the demo: Bluetooth, FIT export, Garmin, workout file import, random routes. Profile, rides and own workouts stay in the browser's local storage. The Pages deployment itself has not run yet |
