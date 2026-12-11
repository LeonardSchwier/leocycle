# Hardware proof of concept (spec phase 0)

**Status: not run.** No result below comes from a real device.

## How to run

```sh
uv run leocycle probe                          # scan, dump services, 60 s of values
uv run leocycle probe --control --seconds 120  # also steps the gradient 0 → 3 → 6 → 0 %
```

Close the Wahoo app, Zwift and head units first; most sensors accept one connection.

## The open risk: KICKR SNAP and FTMS

leocycle controls trainers only through FTMS (`0x1826`, control point `0x2AD9`). Reports differ on whether a KICKR SNAP offers it: current firmware may, older units seem to expose only Cycling Power plus Wahoo's undocumented characteristic `a026e005-0a7d-4ab3-97fa-f1500f9feb8b`. The only source found for its commands says it was never tried on real hardware, so leocycle does not send them. The probe reports which of the two your trainer has.

1. Update the firmware in the Wahoo app.
2. Run the probe.
3. If it reports no FTMS, paste the dump here before any code is written.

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
| | | | |
