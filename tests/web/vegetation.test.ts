import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { leafTint, patchiness, tree } from "../../apps/web/src/world/foliage";
import { RealScenery } from "../../apps/web/src/world/real";
import { SceneryKit } from "../../apps/web/src/world/scenery";
import { SOLID } from "../../apps/web/src/world/leaves";

function trunk(geometry: THREE.BufferGeometry) {
  const uv = geometry.getAttribute("uv");
  const position = geometry.getAttribute("position");
  const colour = geometry.getAttribute("color");
  const points: { y: number; reach: number; light: number }[] = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(uv.getX(i) - SOLID[0]) > 1e-4 || Math.abs(uv.getY(i) - SOLID[1]) > 1e-4) continue;
    if (position.getY(i) > 3.6) continue;
    points.push({ y: position.getY(i), reach: Math.hypot(position.getX(i), position.getZ(i)), light: colour.getX(i) + colour.getY(i) + colour.getZ(i) });
  }
  return points;
}

describe("trees", () => {
  it("have a trunk that flares at the root and is darker low down", () => {
    const points = trunk(tree("oak", true)).filter((p) => p.reach < 1.2);
    const root = points.filter((p) => p.y < 0.05);
    const high = points.filter((p) => p.y > 2.5);
    expect(Math.max(...root.map((p) => p.reach))).toBeGreaterThan(0.38 * 1.4);
    const mean = (list: typeof points) => list.reduce((sum, p) => sum + p.light, 0) / list.length;
    expect(mean(root)).toBeLessThan(mean(high));
  });

  it("are fuller near the camera than far away", () => {
    for (const kind of ["oak", "pine", "scots"] as const) {
      expect(tree(kind, true).getAttribute("position").count).toBeGreaterThan(tree(kind, false).getAttribute("position").count * 1.5);
    }
  });
});

function forest(fine: boolean): number {
  const trees = Array.from({ length: 60 }, (_, i) => [20 + (i % 10) * 9, 20 + Math.floor(i / 10) * 9, 0, 0]);
  const data = {
    theme: "brandenburg", sea: false, road: [], buildings: [], walls: [], trees, roads: [], landmarks: [],
    terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(1) }] },
  };
  const scene = new THREE.Scene();
  const streamed = new RealScenery(scene, data as never, new SceneryKit(fine), { ahead: 500, density: 1, shadows: false });
  streamed.update(new THREE.Vector3(60, 0, 40), 10);
  let count = 0;
  scene.traverse((object) => {
    if (object instanceof THREE.InstancedMesh && object.count && object.material === (object.material as THREE.Material) && object.geometry.getAttribute("uv")) count += object.count;
  });
  streamed.dispose();
  return count;
}

function shaded(shadows: boolean, slope = 0) {
  const trees = Array.from({ length: 12 }, (_, i) => [40 + i * 14, 60, 0, 0]);
  const h = Array.from({ length: 33 * 33 }, (_, i) => (i % 33) * 10 * slope * 10);
  const data = {
    theme: "bavaria", sea: false, road: [], buildings: [], walls: [], trees, roads: [], landmarks: [],
    terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h, k: Array<number>(33 * 33).fill(0) }] },
  };
  const kit = new SceneryKit(false);
  const scene = new THREE.Scene();
  const streamed = new RealScenery(scene, data as never, kit, { ahead: 500, density: 1, shadows });
  streamed.update(new THREE.Vector3(100, 0, 60), 10);
  const found: { at: THREE.Vector3; up: THREE.Vector3 }[] = [];
  const where = new THREE.Matrix4();
  scene.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh) || object.material !== kit.shade) return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, where);
      found.push({ at: new THREE.Vector3().setFromMatrixPosition(where), up: new THREE.Vector3().setFromMatrixColumn(where, 1).normalize() });
    }
  });
  streamed.dispose();
  return found;
}

describe("shade without shadow maps", () => {
  it("lays one soft blot under each tree, just above the ground and away from the sun", () => {
    const blots = shaded(false);
    expect(blots.length).toBe(12);
    for (const { at, up } of blots) {
      expect(at.y).toBeGreaterThan(0);
      expect(at.y).toBeLessThan(0.3);
      expect(up.y).toBeCloseTo(1, 5);
    }
    expect(blots.every(({ at }) => at.z < 60)).toBe(true);
  });

  it("tilts the blot with the slope it lies on", () => {
    const blots = shaded(false, 0.2);
    expect(blots.length).toBe(12);
    for (const { up } of blots) {
      expect(up.x).toBeLessThan(-0.15);
      expect(up.y).toBeLessThan(0.99);
    }
  });

  it("leaves the blots out where real shadows are drawn", () => {
    expect(shaded(true).length).toBe(0);
  });
});

describe("tree variety", () => {
  it("adds bushes and young trees under the forest, except on Low", () => {
    expect(forest(true)).toBeGreaterThan(forest(false) * 1.3);
  });

  it("has a second shape for each common tree with a different crown", () => {
    for (const kind of ["oak", "pine", "spruce", "scots", "olive"] as const) {
      const first = tree(kind, true);
      const second = tree(kind, true, 1);
      first.computeBoundingBox();
      second.computeBoundingBox();
      const [a, b] = [first.boundingBox!, second.boundingBox!];
      const moved = a.min.distanceTo(b.min) + a.max.distanceTo(b.max);
      expect(moved, kind).toBeGreaterThan(0.2);
    }
  });
});

describe("colour variation of plants", () => {
  it("forms patches that change over tens of metres", () => {
    const values = Array.from({ length: 400 }, (_, i) => patchiness((i % 20) * 9, Math.floor(i / 20) * 9));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(1);
    expect(Math.abs(patchiness(100, 100) - patchiness(100.5, 100))).toBeLessThan(0.1);
  });

  it("shifts leaves towards yellow or blue-green without changing brightness much", () => {
    const warm = leafTint(1, 1);
    const cool = leafTint(1, -1);
    expect(warm.r).toBeGreaterThan(cool.r);
    expect(warm.b).toBeLessThan(cool.b);
    expect(Math.abs(warm.g - cool.g)).toBeLessThan(0.05);
  });
});
