import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { RouteDetail } from "../../apps/web/src/api/types";
import { RoadPath, shortestDelta, wrap } from "../../apps/web/src/world/path";
import { CHUNK_METRES, ChunkStreamer, SceneryKit } from "../../apps/web/src/world/scenery";
import { clock, parseDuration, short } from "../../apps/web/src/lib/format";

function circle(length: number): RouteDetail {
  const count = length / 5;
  const radius = length / (2 * Math.PI);
  const angles = Array.from({ length: count }, (_, i) => (i / count) * 2 * Math.PI);
  return {
    id: "t", name: "t", region: "r", description: "", length_m: length, ascent_m: 0, max_grade: 0, start_points: [], profile: [], seed: 3, spacing_m: 5,
    x: angles.map((a) => radius * Math.cos(a)), y: angles.map((a) => 100 + 10 * Math.sin(a)), z: angles.map((a) => radius * Math.sin(a)),
    biomes: [{ from_m: 0, kind: "village" }, { from_m: length * 0.25, kind: "forest" }, { from_m: length * 0.5, kind: "field" }, { from_m: length * 0.75, kind: "meadow" }],
  };
}

describe("road path", () => {
  const path = new RoadPath(circle(2000));

  it("wraps around the loop", () => {
    expect(wrap(-10, 2000)).toBe(1990);
    expect(shortestDelta(1990, 10, 2000)).toBe(20);
    expect(path.point(2000).distanceTo(path.point(0))).toBeLessThan(1e-6);
  });

  it("offsets sideways at right angles to the road", () => {
    const side = path.offset(500, 4).sub(path.point(500));
    expect(side.length()).toBeCloseTo(4, 1);
    expect(Math.abs(side.normalize().dot(path.tangent(500)))).toBeLessThan(0.02);
  });
});

describe("chunk streaming", () => {
  it("keeps memory bounded over several laps and releases everything on dispose", () => {
    const scene = new THREE.Scene();
    const path = new RoadPath(circle(6000));
    const kit = new SceneryKit();
    const streamer = new ChunkStreamer(scene, path, kit, { ahead: 750, density: 0.3, shadows: false });
    const limit = Math.ceil(750 / CHUNK_METRES) + 2;
    for (let distance = 0; distance < 18_000; distance += 50) {
      streamer.update(wrap(distance, path.length), 10);
      expect(streamer.size).toBeLessThanOrEqual(limit);
      expect(scene.children.length).toBe(streamer.size);
    }
    streamer.dispose();
    expect(scene.children).toHaveLength(0);
    kit.dispose();
  });
});

describe("formatting", () => {
  it("reads and writes durations", () => {
    expect(clock(3725.9)).toBe("01:02:05");
    expect(short(59.2)).toBe("1:00");
    expect([parseDuration("5"), parseDuration("1:30"), parseDuration("x"), parseDuration("1:90")]).toEqual([300, 90, null, null]);
  });
});
