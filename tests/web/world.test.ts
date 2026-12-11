import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { RouteDetail } from "../../apps/web/src/api/types";
import { RoadPath, shortestDelta, wrap } from "../../apps/web/src/world/path";
import { CHUNK_METRES, ChunkStreamer, SceneryKit } from "../../apps/web/src/world/scenery";
import { MAX_STEP, nextDetail, RATIO_FLOOR } from "../../apps/web/src/world/detail";
import { landmarkGeometry, terrainGeometry } from "../../apps/web/src/world/real";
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

describe("new landscapes", () => {
  const coast = new RoadPath({ ...circle(2000), biomes: [{ from_m: 0, kind: "coast" }] });
  const alpine = new RoadPath({ ...circle(2000), biomes: [{ from_m: 0, kind: "alpine" }] });

  it("drops to the sea on one side and rises into the mountains", () => {
    expect(coast.ground(300, -120).y).toBeLessThan(coast.point(300).y - 5);
    expect(alpine.ground(300, 180).y).toBeGreaterThan(alpine.point(300).y + 10);
  });

  it("uses simpler trees far from the road", () => {
    const scene = new THREE.Scene();
    const kit = new SceneryKit();
    const streamer = new ChunkStreamer(scene, new RoadPath({ ...circle(2000), biomes: [{ from_m: 0, kind: "forest" }] }), kit, { ahead: 250, density: 1, shadows: false });
    streamer.update(0, 10);
    const used = scene.children.flatMap((group) => group.children).map((child) => (child as THREE.InstancedMesh).geometry);
    expect(used).toContain(kit.pineFar);
    streamer.dispose();
    kit.dispose();
  });
});

describe("automatic detail", () => {
  it("lowers the resolution first and the scenery only after that, and recovers resolution", () => {
    let detail = { ratio: 1, step: 0 };
    for (let i = 0; i < 4; i++) detail = nextDetail(10, 30, 1, detail);
    expect(detail).toEqual({ ratio: RATIO_FLOOR, step: 0 });
    for (let i = 0; i < 5; i++) detail = nextDetail(10, 30, 1, detail);
    expect(detail.step).toBe(MAX_STEP);
    expect(nextDetail(60, 30, 1, detail).ratio).toBeGreaterThan(RATIO_FLOOR);
  });
});

describe("map terrain", () => {
  const tile = { x: 100, z: 200, step: 10, n: 2, h: [0, 0, 0, 0, 100, 0, 0, 0, 0], k: [0, 0, 0, 0, 0, 0, 0, 0, 0] };

  it("places the heights of a tile and leaves out cells covered by finer ground", () => {
    const full = terrainGeometry(tile, false);
    expect([full.getAttribute("position").getX(4), full.getAttribute("position").getY(4), full.getAttribute("position").getZ(4)]).toEqual([110, 10, 210]);
    expect(full.getIndex()?.count).toBe(24);
    expect(terrainGeometry({ ...tile, skip: [0] }, false).getIndex()?.count).toBe(18);
  });

  it("builds the Berlin landmarks", () => {
    for (const kind of ["gate", "column", "tower"] as const) expect(landmarkGeometry(kind).getAttribute("position").count).toBeGreaterThan(100);
  });
});
