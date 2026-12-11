import { describe, expect, it } from "vitest";
import { climbView, elevation, findClimbs, gradeBand, indexes, profileAhead } from "../../apps/web/src/lib/course";

const spacing = 5;
const count = 2000;
const heights = Array.from({ length: count }, (_, i) => {
  const at = i * spacing;
  if (at < 2000) return 100;
  if (at < 4000) return 100 + (at - 2000) * 0.07;
  return 240;
});
const route = { x: heights.map((_, i) => i * spacing), z: heights.map(() => 0), y: heights, spacing_m: spacing, length_m: count * spacing, kind: "loop" as const };
const oneWay = { ...route, kind: "one_way" as const, length_m: (count - 1) * spacing };

describe("climbs on the course", () => {
  it("finds a sustained climb and describes it ahead and while riding it", () => {
    const climbs = findClimbs(route);
    expect(climbs).toHaveLength(1);
    expect(climbs[0].start).toBeGreaterThan(1900);
    expect(climbs[0].end).toBeLessThan(4100);
    const ahead = climbView(route, climbs, 1200);
    expect(ahead?.state).toBe("ahead");
    if (ahead?.state === "ahead") {
      expect(ahead.until).toBeCloseTo(climbs[0].start - 1200, 0);
      expect(ahead.gradient).toBeGreaterThan(6.5);
    }
    const on = climbView(route, climbs, 3000);
    expect(on?.state).toBe("on");
    if (on?.state === "on") {
      expect(on.remaining).toBeCloseTo(climbs[0].end - 3000, 0);
      expect(on.gradient).toBeCloseTo(7, 0);
    }
    expect(climbView(route, climbs, 6000)).toBeNull();
  });

  it("samples the profile ahead and sorts gradients into bands", () => {
    const window = profileAhead(route, 1900, 200, 3000, 25);
    expect(window[0].distance).toBe(-200);
    expect(window.at(-1)?.distance).toBe(3000);
    expect([-2, 1, 4, 7, 12].map(gradeBand)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("a one-way course", () => {
  it("stops at the finish instead of wrapping", () => {
    expect(elevation(oneWay, oneWay.length_m + 500)).toBe(elevation(oneWay, oneWay.length_m));
    expect(elevation(oneWay, -500)).toBe(100);
    expect(elevation(route, route.length_m + 5)).toBe(elevation(route, 5));
    expect(indexes(oneWay, count, oneWay.length_m)).toEqual([count - 1, count - 1, 0]);
  });

  it("shows no climb from the other end of the route", () => {
    const climbs = findClimbs(oneWay);
    expect(climbView(oneWay, climbs, oneWay.length_m - 5)).toBeNull();
    expect(climbView(route, climbs, route.length_m - 5)?.state).toBe("ahead");
  });

  it("cuts the profile ahead at the finish and at the start", () => {
    const near = profileAhead(oneWay, oneWay.length_m - 100, 200, 3000, 25);
    expect(near.at(-1)?.distance).toBe(100);
    expect(near[0].distance).toBe(-200);
    const start = profileAhead(oneWay, 50, 200, 3000, 25);
    expect(start[0].distance).toBe(-50);
    expect(profileAhead(route, route.length_m - 100, 200, 3000, 25).at(-1)?.distance).toBe(3000);
  });
});
