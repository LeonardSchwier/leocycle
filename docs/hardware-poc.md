# Hardware proof of concept (spec phase 0)

**Status: the KICKR SNAP is controllable through Wahoo's protocol, shown by the probe.** The app's own adapter has not run on the trainer yet. Heart rate and macOS are untested.

## How to run

```sh
uv run leocycle probe                          # scan, dump services, 60 s of values
uv run leocycle probe --control --seconds 120  # also steps the gradient 0 → 3 → 6 → 0 %
```

Close the Wahoo app, Zwift and head units first; most sensors accept one connection.

## Trainer control: Wahoo's own protocol

The KICKR SNAP offers no FTMS (`0x1826`). It has Wahoo's characteristic `a026e005-0a7d-4ab3-97fa-f1500f9feb8b` inside the Cycling Power service. Wahoo does not publish its commands. The encoding below comes from [qdomyos-zwift](https://github.com/cagnulein/qdomyos-zwift/blob/master/src/devices/wahookickrsnapbike/wahookickrsnapbike.cpp), [GoldenCheetah](https://github.com/GoldenCheetah/GoldenCheetah/blob/master/src/Train/BT40Device.cpp) and [Rullo](https://github.com/rsorrentino/rullo/blob/main/src/rullo/devices/wahoo.py), which follows the other two.

| Command | Bytes (little endian) |
|---|---|
| Unlock | `20 ee fc` |
| Simulation mode | `43`, mass ×100, rolling resistance ×10000, wind resistance ×1000 |
| Gradient | `46`, (fraction + 1) × 65535 / 2 |
| Target power | `42`, watts |

qdomyos-zwift scales rolling resistance by 1000, the others by 10000. leocycle uses 10000. A response starting `01 <command> 01` is read as accepted.

On 2026-12-11 the trainer obeyed these commands, with a Quarq power meter measuring independently:

| Step | Response | Measured |
|---|---|---|
| Unlock | `01 20 02` (not accepted) | the later commands work anyway |
| Simulation mode | `01 43 01 00` | |
| Gradient 0 % | `01 46 01 00 00 80` | cadence rose to 49 rpm at 57–117 W |
| Gradient 6 % | `01 46 01 00 ae 87` | cadence fell to 16–24 rpm at 67–158 W |
| Target 100 W | `01 42 01 00 64 00` | mean 98 W once settled |
| Target 180 W | `01 42 01 00 b4 00` | mean 171 W once settled, range 142–195 W |

The app uses simulation mode, gradient and target power. Simulation mode is sent again after a target power. Direct resistance (`0x40`), wind speed and wheel circumference were not tested and are not sent.

## Implemented from the Bluetooth specifications

| Characteristic | Use |
|---|---|
| `0x2ACC` Fitness Machine Feature | which control targets exist |
| `0x2AD9` Control Point | request control, start, stop, simulation (`0x11`), target power (`0x05`), resistance (`0x04`) |
| `0x2AD6`, `0x2AD8` | resistance and power ranges |
| `0x2AD2` Indoor Bike Data | trainer power, diagnostics only |
| `0x2A63` Cycling Power Measurement | power and cadence |
| `0x2A37` Heart Rate Measurement | heart rate |

## Results

| Date | Platform | Device and firmware | Finding |
|---|---|---|---|
| 2026-12-11 | Fedora | KICKR SNAP | no FTMS; Cycling Power with `a026e005`; other Wahoo services `a026ee01`, `ee03`, `ee06`, `ee0b` |
| 2026-12-11 | Fedora | KICKR SNAP | its Cycling Power notifications connect; the probe wrongly used them as rider power while the power meter was asleep (fixed) |
| 2026-12-11 | Fedora | Quarq (SRAM) power meter | Cycling Power service; power and cadence while pedalling |
| 2026-12-11 | Fedora | Heart rate strap | not found |
| 2026-12-11 | Fedora | App | started, a sensor connected from the Geräte page, Garmin account connected; owner reported no other problems with the sensors |
| 2026-12-11 | Fedora | App | owner confirmed that Garmin Connect upload works |
