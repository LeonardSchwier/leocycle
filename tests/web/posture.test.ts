import { describe, expect, it } from "vitest";
import { postureTarget, seated, settle, standsUp } from "../../apps/web/src/world/posture";

const flat = { speed: 8, grade: 0, power: 200 };

describe("riding position target", () => {
  it("sits neutral at an ordinary pace on the flat", () => {
    expect(postureTarget(flat, false)).toEqual({ aero: 0, upright: 0, standing: 0 });
  });

  it("tucks low when fast or going downhill", () => {
    expect(postureTarget({ ...flat, speed: 14 }, false).aero).toBe(1);
    expect(postureTarget({ speed: 10, grade: -6, power: 0 }, false).aero).toBe(1);
    expect(postureTarget({ speed: 11, grade: -1, power: 150 }, false).aero).toBeGreaterThan(0.3);
  });

  it("sits up when slow or climbing", () => {
    expect(postureTarget({ speed: 4, grade: 5, power: 250 }, false)).toEqual({ aero: 0, upright: 1, standing: 0 });
    expect(postureTarget({ speed: 1.5, grade: 0, power: 50 }, false).upright).toBe(1);
  });

  it("stands up on steep climbs and on hard efforts at low speed", () => {
    expect(postureTarget({ speed: 3, grade: 10, power: 280 }, false).standing).toBe(1);
    expect(postureTarget({ speed: 4, grade: 4, power: 450 }, false).standing).toBe(1);
    expect(postureTarget({ speed: 0, grade: 12, power: 0 }, true).standing).toBe(0);
  });

  it("uses hysteresis around the steep-climb threshold", () => {
    const steep = { speed: 3, grade: 8, power: 250 };
    expect(standsUp(steep, false)).toBe(false);
    expect(standsUp(steep, true)).toBe(true);
    expect(standsUp({ ...steep, grade: 6 }, true)).toBe(false);
  });
});

describe("riding position over time", () => {
  it("eases into a new position without jumps", () => {
    let state = seated();
    const steps: number[] = [];
    for (let frame = 0; frame < 120; frame++) {
      const before = state.now.standing;
      state = settle(state, { speed: 3, grade: 10, power: 280 }, 1 / 60);
      steps.push(state.now.standing - before);
    }
    expect(Math.max(...steps)).toBeLessThan(0.05);
    expect(steps[0]).toBeLessThan(steps[20]);
    expect(steps[119]).toBeLessThan(steps[20]);
    expect(state.now.standing).toBeGreaterThan(0.9);
  });

  it("does not flicker when the gradient wobbles around the threshold", () => {
    let state = seated();
    let changes = 0;
    for (let frame = 0; frame < 600; frame++) {
      const was = state.standing;
      state = settle(state, { speed: 3, grade: frame % 2 ? 9.2 : 8.4, power: 250 }, 1 / 60);
      if (state.standing !== was) changes++;
    }
    expect(changes).toBe(1);
  });
});
