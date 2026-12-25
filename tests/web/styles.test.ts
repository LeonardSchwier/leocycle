import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RealScenery } from "../../apps/web/src/world/real";
import { SceneryKit } from "../../apps/web/src/world/scenery";

function walls(theme: string, fine = true, height = 7): THREE.BufferGeometry {
  const buildings = Array.from({ length: 6 }, (_, i) => ({ p: [i * 30, 0, i * 30 + 12, 0, i * 30 + 12, 8, i * 30, 8], h: height, y: 0 }));
  const data = {
    theme, sea: false, road: [], buildings, walls: [], trees: [], roads: [], landmarks: [],
    terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h: Array<number>(33 * 33).fill(0), k: Array<number>(33 * 33).fill(0) }] },
  };
  const scene = new THREE.Scene();
  const streamed = new RealScenery(scene, data, new SceneryKit(fine), { ahead: 500, density: 1, shadows: false });
  streamed.update(new THREE.Vector3(80, 0, 4), 10);
  const mesh = scene.children[0].children.find((child) => (child as THREE.Mesh).material instanceof THREE.Material && ((child as THREE.Mesh).material as THREE.Material).customProgramCacheKey().startsWith("wall:")) as THREE.Mesh;
  const geometry = mesh.geometry.clone();
  streamed.dispose();
  return geometry;
}

function coloured(geometry: THREE.BufferGeometry, hex: number): number {
  const target = new THREE.Color(hex);
  const colour = geometry.getAttribute("color");
  let count = 0;
  for (let i = 0; i < colour.count; i++) if (Math.abs(colour.getX(i) - target.r) + Math.abs(colour.getY(i) - target.g) + Math.abs(colour.getZ(i) - target.b) < 0.01) count++;
  return count;
}

describe("regional house styles", () => {
  it("gives Alpine houses deep eaves", () => {
    const [alpine, plain] = [walls("bavaria"), walls("brandenburg")].map((geometry) => { geometry.computeBoundingBox(); return -geometry.boundingBox!.min.z; });
    expect(alpine).toBeGreaterThan(plain + 0.3);
  });

  it("frames Franconian plaster houses with dark timber, but not elsewhere or on Low", () => {
    expect(coloured(walls("franconia"), 0x3b2a1e)).toBeGreaterThan(0);
    expect(coloured(walls("brandenburg"), 0x3b2a1e)).toBe(0);
    expect(coloured(walls("franconia", false), 0x3b2a1e)).toBe(0);
  });

  it("marks the panel joints of Berlin blocks", () => {
    const [berlin, hamburg] = [walls("berlin", true, 24), walls("hamburg", true, 24)];
    expect(berlin.getAttribute("position").count).toBeGreaterThan(hamburg.getAttribute("position").count);
  });
});

describe("houses on a slope", () => {
  it("carry their walls down to the lowest ground under them, so no corner hangs in the air", () => {
    const h = Array.from({ length: 33 * 33 }, (_, i) => -(i % 33) * 10 * 0.3 * 10);
    const data = {
      theme: "mallorca", sea: false, road: [], buildings: [{ p: [40, 40, 52, 40, 52, 48, 40, 48], h: 7, y: -12 }], walls: [], trees: [], roads: [], landmarks: [],
      terrain: { tiles: [{ x: 0, z: 0, step: 10, n: 32, h, k: Array<number>(33 * 33).fill(0) }] },
    };
    const scene = new THREE.Scene();
    const streamed = new RealScenery(scene, data, new SceneryKit(true), { ahead: 500, density: 1, shadows: false });
    streamed.update(new THREE.Vector3(46, 0, 44), 10);
    const mesh = scene.children[0].children.find((child) => ((child as THREE.Mesh).material as THREE.Material).customProgramCacheKey().startsWith("wall:")) as THREE.Mesh;
    mesh.geometry.computeBoundingBox();
    const lowest = mesh.geometry.boundingBox!.min.y;
    streamed.dispose();
    expect(lowest).toBeLessThan(-15.6);
    expect(lowest).toBeGreaterThan(-17.5);
  });
});
