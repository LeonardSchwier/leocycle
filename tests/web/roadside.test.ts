import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RealScenery } from "../../apps/web/src/world/real";
import { SceneryKit } from "../../apps/web/src/world/scenery";

const SIZE = 32;

function world(theme: string, options: { drop?: boolean; houses?: boolean; fine?: boolean } = {}) {
  const h = Array.from({ length: (SIZE + 1) ** 2 }, (_, i) => (options.drop && Math.floor(i / (SIZE + 1)) <= 9 ? -60 : 0));
  const road = Array.from({ length: 57 }, (_, i) => [20 + i * 5, 100, 0]).flat();
  const ring = [0, 0, 10, 0, 10, 8, 0, 8];
  const buildings = options.houses ? Array.from({ length: 10 }, (_, i) => ({ p: ring.map((v, j) => v + (j % 2 ? 110 : 20 + i * 28)), h: 7, y: 0 })) : [];
  const data = {
    theme, sea: false, road, buildings, walls: [], trees: [], roads: [], landmarks: [],
    terrain: { tiles: [{ x: 0, z: 0, step: 10, n: SIZE, h, k: Array<number>((SIZE + 1) ** 2).fill(0) }] },
  };
  const kit = new SceneryKit(options.fine ?? true);
  const scene = new THREE.Scene();
  const streamed = new RealScenery(scene, data, kit, { ahead: 500, density: 1, shadows: false });
  streamed.update(new THREE.Vector3(160, 0, 100), 10);
  const found = { delineators: 0, lamps: 0, rails: 0 };
  scene.traverse((object) => {
    if (object instanceof THREE.InstancedMesh && object.geometry === kit.delineator) found.delineators += object.count;
    if (object instanceof THREE.InstancedMesh && object.geometry === kit.lamp) found.lamps += object.count;
    if (object instanceof THREE.Mesh && object.material === kit.metal) found.rails += object.geometry.getAttribute("position").count;
  });
  streamed.dispose();
  return found;
}

describe("roadside furniture", () => {
  it("puts white posts beside a country road every 40 m, on both sides", () => {
    const { delineators, rails } = world("bavaria");
    expect(delineators).toBeGreaterThanOrEqual(12);
    expect(delineators).toBeLessThanOrEqual(16);
    expect(rails).toBe(0);
  });

  it("leaves the posts out in town and adds street lamps in Berlin", () => {
    expect(world("bavaria", { houses: true }).delineators).toBeLessThan(world("bavaria").delineators);
    expect(world("berlin").lamps).toBeGreaterThan(5);
    expect(world("berlin").delineators).toBe(0);
  });

  it("guards a drop beside the road with a rail, or a stone wall on Mallorca", () => {
    expect(world("bavaria", { drop: true }).rails).toBeGreaterThan(0);
    const mallorca = world("mallorca", { drop: true });
    expect(mallorca.rails).toBe(0);
    expect(mallorca.delineators).toBe(0);
  });

  it("adds nothing on Low", () => {
    expect(world("bavaria", { drop: true, fine: false })).toEqual({ delineators: 0, lamps: 0, rails: 0 });
  });
});
