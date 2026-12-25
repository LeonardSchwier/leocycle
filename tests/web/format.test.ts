import { afterEach, describe, expect, it } from "vitest";
import { deviceName, distance, distanceUnit, setUnits, speed, speedUnit } from "../../apps/web/src/lib/format";

describe("units", () => {
  afterEach(() => setUnits("metric"));

  it("shows speed and distance in kilometres by default and in miles on request", () => {
    expect([speed(32.2), speedUnit(), distance(16093.44), distanceUnit()]).toEqual(["32.2", "km/h", "16.1", "km"]);
    setUnits("imperial");
    expect([speed(32.18688), speedUnit(), distance(16093.44), distanceUnit()]).toEqual(["20.0", "mph", "10.0", "mi"]);
    expect(speed(null)).toBe("–");
  });
});

describe("device names", () => {
  it("names simulated devices in the language of the interface, whatever the backend calls them", () => {
    expect(deviceName("sim:trainer", "Simulierter Trainer")).toBe("Simulated trainer");
    expect(deviceName("sim:heart", null)).toBe("Simulated heart rate sensor");
  });

  it("keeps the name a real device reports", () => {
    expect(deviceName("AA:BB:CC:DD:EE:FF", "KICKR SNAP")).toBe("KICKR SNAP");
    expect(deviceName(null, null)).toBeNull();
  });
});
