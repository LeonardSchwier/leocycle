import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { RouteDetail } from "../../apps/web/src/api/types";
import { RoadPath, shortestDelta, wrap } from "../../apps/web/src/world/path";
import { CHUNK_METRES, ChunkStreamer, SceneryKit } from "../../apps/web/src/world/scenery";
import { MAX_STEP, nextDetail, RATIO_FLOOR, release, softwareRenderer } from "../../apps/web/src/world/detail";
import { GroundHeight, landmarkGeometry, RealScenery, terrainGeometry } from "../../apps/web/src/world/real";
import { themeFor } from "../../apps/web/src/world/themes";
import { keepInView, lean } from "../../apps/web/src/world/world";
import { clock, parseDuration, short } from "../../apps/web/src/lib/format";

function circle(length: number, kind: RouteDetail["kind"] = "loop"): RouteDetail {
  const count = length / 5;
  const radius = length / (2 * Math.PI);
  const angles = Array.from({ length: count }, (_, i) => (i / count) * 2 * Math.PI);
  return {
    id: "t", name: "t", region: "r", kind, description: "", length_m: length, ascent_m: 0, max_grade: 0, start_points: [], profile: [], seed: 3, spacing_m: 5,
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

function outAndBack(): RouteDetail {
  const steps = 200;
  const lane = 1.6;
  const out = Array.from({ length: steps }, (_, i) => [i * 5, lane]);
  const back = out.map(([x]) => [x, -lane]).reverse();
  const bend = (x: number, from: number, sweep: number) => [1, 2, 3].map((k) => [x + lane * Math.cos(from + (sweep * k) / 4), lane * Math.sin(from + (sweep * k) / 4)]);
  const points = [...out, ...bend((steps - 1) * 5, Math.PI / 2, -Math.PI), ...back, ...bend(0, -Math.PI / 2, -Math.PI)];
  return {
    ...circle(points.length * 5, "out_and_back"),
    x: points.map(([x]) => x), z: points.map(([, z]) => z), y: points.map(() => 100),
  };
}

describe("turning round on an out-and-back road", () => {
  const route = outAndBack();
  const path = new RoadPath(route);
  const end = (200 - 1) * 5;

  it("rides a smooth U-turn that stays on the road", () => {
    const heading = new THREE.Vector3();
    let previous = path.pose(900, 0);
    let angle = Math.atan2(path.tangent(900).x, path.tangent(900).z);
    let biggestStep = 0;
    let sharpest = 0;
    let furthest = 0;
    for (let d = 900.1; d < 1100; d += 0.1) {
      const here = path.pose(d, 0, new THREE.Vector3(), heading);
      const now = Math.atan2(heading.x, heading.z);
      biggestStep = Math.max(biggestStep, here.distanceTo(previous));
      sharpest = Math.max(sharpest, Math.abs(Math.atan2(Math.sin(now - angle), Math.cos(now - angle))));
      furthest = Math.max(furthest, here.x - end);
      expect(Math.abs(here.z)).toBeLessThan(3.2);
      previous = here;
      angle = now;
    }
    expect(biggestStep).toBeLessThan(0.2);
    expect(sharpest).toBeLessThan(0.05);
    expect(furthest).toBeGreaterThan(0);
    expect(furthest).toBeLessThan(1.6);
  });

  it("turns round at both ends and leaves the straight road as it was", () => {
    const heading = new THREE.Vector3();
    path.pose(end + 30, 0, new THREE.Vector3(), heading);
    expect(heading.x).toBeCloseTo(-1, 3);
    path.pose(end + 10, 0, new THREE.Vector3(), heading);
    expect(Math.abs(heading.x)).toBeLessThan(0.99);
    expect(path.pose(500, 0.85).distanceTo(path.offset(500, 0.85))).toBeLessThan(1e-9);
    path.pose(route.length_m - 10, 0, new THREE.Vector3(), heading);
    expect(Math.abs(heading.x)).toBeLessThan(0.99);
  });

  it("treats a hairpin bend as a bend, not as the place to turn round", () => {
    const hairpin = Array.from({ length: 80 }, (_, i) => {
      const angle = Math.min(Math.max((i - 38) / 4, 0), 1) * Math.PI;
      const ahead = Math.min(i, 38) * 5 + Math.sin(angle) * 1.6 - Math.max(i - 42, 0) * 5;
      return [ahead, 1.6 * Math.cos(angle) + Math.max(i - 42, 0) * 1.5];
    });
    const bent = new RoadPath({ ...route, x: [...route.x, ...hairpin.map(([x]) => x + 2000)], z: [...route.z, ...hairpin.map(([, z]) => z + 50)], y: [...route.y, ...hairpin.map(() => 100)], length_m: (route.x.length + hairpin.length) * 5 });
    const where = (route.x.length + 40) * 5;
    expect(bent.pose(where, 0.85).distanceTo(bent.offset(where, 0.85))).toBeLessThan(1e-9);
  });

  it("leans the rider into the turn and back up on the straight", () => {
    const last = { at: new THREE.Vector3(0, 0, 0), heading: 0 };
    const turning = new THREE.Vector3(Math.sin(0.05), 0, Math.cos(0.05));
    let angle = 0;
    for (let i = 0; i < 60; i++) angle = lean(angle, new THREE.Vector3(0, 0, 0.2), turning, last, 1 / 60);
    expect(angle).toBeGreaterThan(0.2);
    for (let i = 0; i < 60; i++) angle = lean(angle, new THREE.Vector3(0, 0, 0.2), new THREE.Vector3(0, 0, 1), last, 1 / 60);
    expect(Math.abs(angle)).toBeLessThan(0.01);
  });
});

describe("one-way road path", () => {
  const line = circle(2000, "one_way");
  const path = new RoadPath({ ...line, x: line.x.slice(0, 200), y: line.y.slice(0, 200), z: line.z.slice(0, 200), length_m: 995 });

  it("stops at both ends instead of wrapping", () => {
    expect(path.clamp(-50)).toBe(0);
    expect(path.clamp(5000)).toBe(995);
    expect(path.delta(990, 5)).toBe(-985);
    expect(path.point(-30).distanceTo(path.point(0))).toBe(0);
    expect(path.point(2000).distanceTo(path.point(995))).toBe(0);
    expect(path.point(995).distanceTo(path.point(0))).toBeGreaterThan(100);
  });

  it("keeps a heading and a sideways offset at the finish", () => {
    const end = path.offset(995, 1.4);
    expect(Number.isFinite(end.x + end.y + end.z)).toBe(true);
    expect(path.tangent(995).length()).toBeCloseTo(1, 5);
    expect(path.tangent(0).length()).toBeCloseTo(1, 5);
  });

  it("lets the camera look on along the road past the finish", () => {
    const [end, ahead] = [path.pose(995, 1.4), path.pose(995 + 7, 1.4)];
    expect(ahead.distanceTo(end)).toBeCloseTo(7, 3);
    expect(ahead.clone().sub(end).normalize().dot(path.tangent(995))).toBeCloseTo(1, 5);
    expect(path.pose(-6, 1.4).distanceTo(path.pose(0, 1.4))).toBeCloseTo(6, 3);
  });

  it("streams scenery chunks without wrapping to the other end", () => {
    const scene = new THREE.Scene();
    const streamer = new ChunkStreamer(scene, path, new SceneryKit(), { ahead: 750, density: 0.3, shadows: false });
    streamer.update(path.clamp(990), 10);
    expect(streamer.size).toBe(2);
    streamer.update(path.clamp(5), 10);
    expect(streamer.size).toBe(4);
    streamer.dispose();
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

  it("does not force the context away on a software renderer, where that waits for every queued frame", () => {
    const calls: string[] = [];
    const renderer = (name: string) => ({ dispose: () => calls.push(`${name} dispose`), forceContextLoss: () => calls.push(`${name} lose`), domElement: { remove: () => calls.push(`${name} remove`) } as HTMLCanvasElement });
    release(renderer("gpu"), false);
    release(renderer("cpu"), true);
    expect(calls).toEqual(["gpu dispose", "gpu lose", "gpu remove", "cpu dispose", "cpu remove"]);
  });

  it("recognises software rendering, where the ride falls back to low graphics", () => {
    expect(softwareRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)")).toBe(true);
    expect(softwareRenderer("llvmpipe (LLVM 19.1.0, 256 bits)")).toBe(true);
    expect(softwareRenderer("ANGLE (Intel, Mesa Intel(R) Graphics (RPL-U), OpenGL ES 3.2)")).toBe(false);
    expect(softwareRenderer("")).toBe(false);
  });
});

describe("map terrain", () => {
  const tile = { x: 100, z: 200, step: 10, n: 2, h: [0, 0, 0, 0, 100, 0, 0, 0, 0], k: [0, 0, 0, 0, 0, 0, 0, 0, 0] };

  it("places the heights of a tile and leaves out cells covered by finer ground", () => {
    const full = terrainGeometry(tile, themeFor("berlin"));
    expect([full.getAttribute("position").getX(4), full.getAttribute("position").getY(4), full.getAttribute("position").getZ(4)]).toEqual([110, 10, 210]);
    expect(full.getIndex()?.count).toBe(24);
    expect(terrainGeometry({ ...tile, skip: [0] }, themeFor("berlin")).getIndex()?.count).toBe(18);
  });

  it("builds the Berlin landmarks", () => {
    for (const kind of ["gate", "column"] as const) expect(landmarkGeometry(kind).getAttribute("position").count).toBeGreaterThan(100);
  });
});

describe("map scenery streaming", () => {
  const flat = (x: number) => ({ x, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(0) });
  const data = {
    theme: "bavaria", sea: false, road: [], buildings: [], walls: [], trees: [], roads: [], landmarks: [],
    terrain: { tiles: [flat(0), flat(3200), flat(32000)] },
  };

  it("holds only the ground near the rider and releases what is left behind", () => {
    const scene = new THREE.Scene();
    const streamed = new RealScenery(scene, data, new SceneryKit(), { ahead: 500, density: 1, shadows: false });
    streamed.update(new THREE.Vector3(100, 0, 100), 10);
    expect(streamed.size).toBe(1);
    streamed.update(new THREE.Vector3(32100, 0, 100), 10);
    expect(streamed.size).toBe(1);
    expect(scene.children).toHaveLength(1);
    streamed.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

describe("map buildings", () => {
  it("tells the wall shader which faces are plaster or brick, roof tiles, glass or plain paint", () => {
    const ring = [0, 0, 12, 0, 12, 8, 0, 8];
    const buildings = Array.from({ length: 8 }, (_, i) => ({ p: ring.map((value, j) => value + (j % 2 ? 0 : i * 20)), h: 7, y: 0 }));
    const data = {
      theme: "brandenburg", sea: false, road: [], buildings, walls: [], trees: [], roads: [], landmarks: [],
      terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(0) }] },
    };
    const scene = new THREE.Scene();
    const streamed = new RealScenery(scene, data, new SceneryKit(), { ahead: 500, density: 1, shadows: false });
    streamed.update(new THREE.Vector3(50, 0, 50), 10);
    const walls = scene.children[0].children.find((child) => (child as THREE.Mesh).material instanceof THREE.Material && ((child as THREE.Mesh).material as THREE.Material).customProgramCacheKey() === "wall:true") as THREE.Mesh;
    const soil = walls.geometry.getAttribute("soil");
    const tagged = new Set(Array.from({ length: soil.count }, (_, i) => [soil.getX(i), soil.getY(i), soil.getZ(i), soil.getW(i)].join("")));
    expect([...tagged].sort()).toEqual(["0000", "0001", "0010", "0100", "1000"]);
    streamed.dispose();
  });

  it("tells the wall shader how high each wall point is above the ground and below the eaves", () => {
    const ring = [0, 0, 12, 0, 12, 8, 0, 8];
    const data = {
      theme: "brandenburg", sea: false, road: [], buildings: [{ p: ring, h: 7, y: 3 }], walls: [], trees: [], roads: [], landmarks: [],
      terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(0) }] },
    };
    const scene = new THREE.Scene();
    const streamed = new RealScenery(scene, data, new SceneryKit(), { ahead: 500, density: 1, shadows: false });
    streamed.update(new THREE.Vector3(6, 0, 4), 10);
    const walls = scene.children[0].children.find((child) => (child as THREE.Mesh).material instanceof THREE.Material && ((child as THREE.Mesh).material as THREE.Material).customProgramCacheKey() === "wall:true") as THREE.Mesh;
    const position = walls.geometry.getAttribute("position");
    const weather = walls.geometry.getAttribute("uv");
    const soil = walls.geometry.getAttribute("soil");
    let plaster = 0;
    for (let i = 0; i < position.count; i++) {
      if (weather.getX(i) === 99) continue;
      expect(weather.getX(i)).toBeCloseTo(position.getY(i) - 3, 4);
      expect(weather.getY(i)).toBeCloseTo(10 - position.getY(i), 4);
      if (soil.getX(i) + soil.getY(i) > 0.5) plaster++;
    }
    expect(plaster).toBeGreaterThan(0);
    streamed.dispose();
  });
});

describe("chase camera", () => {
  it("keeps the rider in the picture when the road bends sharply", () => {
    const eye = new THREE.Vector3(0, 2, 0);
    const rider = new THREE.Vector3(0, 0, 3);
    expect(keepInView(eye, new THREE.Vector3(1, 1, 9), rider).x).toBeCloseTo(1);
    const turned = keepInView(eye, new THREE.Vector3(9, 1, 0), rider);
    expect(Math.atan2(turned.x, turned.z)).toBeCloseTo(0.35);
    expect(turned.y).toBeCloseTo(1);
  });
});

describe("ground height under scenery", () => {
  it("follows the drawn terrain triangles and prefers the finer tile", () => {
    const fine = { x: 0, z: 0, step: 10, n: 2, h: [0, 100, 0, 200, 300, 0, 0, 0, 0], k: Array<number>(9).fill(0) };
    const coarse = { x: 0, z: 0, step: 40, n: 1, h: [900, 900, 900, 900], k: [0, 0, 0, 0], skip: [] };
    const ground = new GroundHeight([coarse, fine]);
    expect(ground.at(0, 0)).toBeCloseTo(0);
    expect(ground.at(10, 0)).toBeCloseTo(10);
    expect(ground.at(5, 0)).toBeCloseTo(5);
    expect(ground.at(0, 5)).toBeCloseTo(10);
    expect(ground.at(9, 9)).toBeCloseTo(27);
    expect(ground.at(30, 30)).toBeCloseTo(90);
    expect(ground.at(-5, 0)).toBeNull();
  });

  it("tells the land cover at the nearest terrain point, from the finer tile first", () => {
    const fine = { x: 0, z: 0, step: 10, n: 2, h: Array<number>(9).fill(0), k: [0, 0, 1, 0, 6, 1, 0, 0, 0] };
    const coarse = { x: 0, z: 0, step: 40, n: 1, h: [0, 0, 0, 0], k: [4, 4, 4, 4], skip: [] };
    const ground = new GroundHeight([coarse, fine]);
    expect(ground.kind(1, 1)).toBe(0);
    expect(ground.kind(11, 9)).toBe(6);
    expect(ground.kind(19, 2)).toBe(1);
    expect(ground.kind(35, 35)).toBe(4);
    expect(ground.kind(-30, 0)).toBeNull();
  });
});
