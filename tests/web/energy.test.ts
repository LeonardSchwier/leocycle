import { describe, expect, it } from "vitest";
import { KCAL_PER_KJ, kcalFromKj } from "../../apps/web/src/lib/energy";

describe("energy", () => {
  it("converts kilojoules of work to kilocalories at 24 % gross efficiency", () => {
    expect(KCAL_PER_KJ).toBeCloseTo(0.996, 3);
    expect(kcalFromKj(0)).toBe(0);
    expect(kcalFromKj(1000)).toBeCloseTo(1000 / 4.184 / 0.24, 6);
    expect(kcalFromKj(1000)).not.toBeCloseTo(1000, 0);
  });
});
