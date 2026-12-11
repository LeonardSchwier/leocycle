import { afterEach, describe, expect, it } from "vitest";
import { distance, distanceUnit, setUnits, speed, speedUnit } from "../../apps/web/src/lib/format";

describe("units", () => {
  afterEach(() => setUnits("metric"));

  it("shows speed and distance in kilometres by default and in miles on request", () => {
    expect([speed(32.2), speedUnit(), distance(16093.44), distanceUnit()]).toEqual(["32.2", "km/h", "16.1", "km"]);
    setUnits("imperial");
    expect([speed(32.18688), speedUnit(), distance(16093.44), distanceUnit()]).toEqual(["20.0", "mph", "10.0", "mi"]);
    expect(speed(null)).toBe("–");
  });
});
