import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RealScenery } from "../../apps/web/src/world/real";
import { SceneryKit } from "../../apps/web/src/world/scenery";

function meadow(fine: boolean, aside: number): number {
  const road = Array.from({ length: 57 }, (_, i) => [20 + i * 5, 100, 0]).flat();
  const data = {
    theme: "bavaria", sea: false, road, buildings: [], walls: [], trees: [], roads: [], landmarks: [],
    terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(0) }] },
  };
  const kit = new SceneryKit(fine);
  const scene = new THREE.Scene();
  const streamed = new RealScenery(scene, data, kit, { ahead: 500, density: 1, shadows: false });
  streamed.update(new THREE.Vector3(160, 0, 100), 10);
  let count = 0;
  const where = new THREE.Matrix4();
  const at = new THREE.Vector3();
  scene.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh) || object.geometry !== kit.meadow) return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, where);
      at.setFromMatrixPosition(where);
      if (Math.abs(at.z - 100) < aside) count++;
    }
  });
  streamed.dispose();
  return count;
}

describe("roadside grass", () => {
  it("covers the first fourteen metres beside the road densely, except on Low", () => {
    const [fine, low] = [meadow(true, 13), meadow(false, 13)];
    expect(fine).toBeGreaterThan(low * 3);
    expect(fine / (280 * 2 * 10)).toBeGreaterThan(2);
  });

  it("keeps a continuous band of grass beside the road on Low, without the separate blade tufts", () => {
    expect(meadow(false, 16) / 280).toBeGreaterThan(20);
    expect(meadow(false, 40)).toBe(meadow(false, 18));
  });

  it("leaves the wider meadow as it was", () => {
    expect(meadow(true, 40) - meadow(true, 18)).toBeGreaterThan(0);
  });
});
