import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { RouteDetail } from "../../apps/web/src/api/types";
import { surface } from "../../apps/web/src/world/materials";
import { RoadPath } from "../../apps/web/src/world/path";
import { SOIL, terrainGeometry } from "../../apps/web/src/world/real";
import { ChunkStreamer, groundColour, SceneryKit } from "../../apps/web/src/world/scenery";
import { themeFor } from "../../apps/web/src/world/themes";

function line(kind: RouteDetail["biomes"][number]["kind"]): RouteDetail {
  const count = 400;
  return {
    id: "t", name: "t", region: "r", kind: "loop", description: "", length_m: count * 5, ascent_m: 0, max_grade: 0, start_points: [], profile: [], seed: 3, spacing_m: 5,
    x: Array.from({ length: count }, (_, i) => 300 * Math.cos((i / count) * 2 * Math.PI)),
    y: Array<number>(count).fill(100),
    z: Array.from({ length: count }, (_, i) => 300 * Math.sin((i / count) * 2 * Math.PI)),
    biomes: [{ from_m: 0, kind }],
  };
}

describe("ground surfaces", () => {
  it("marks water, rock and bare ground in map terrain so the shader picks the right picture", () => {
    const tile = { x: 0, z: 0, step: 10, n: 1, h: [0, 0, 0, 0], k: [0, 4, 5, 6] };
    const soil = terrainGeometry(tile, themeFor("bavaria")).getAttribute("soil");
    expect(Array.from({ length: 4 }, (_, i) => [soil.getX(i), soil.getY(i), soil.getZ(i), soil.getW(i)])).toEqual([0, 4, 5, 6].map((k) => SOIL[k].map(Math.fround)));
    expect(SOIL[6][3]).toBe(0);
    expect(SOIL.filter((soil) => soil[3] === 0)).toHaveLength(1);
  });

  it("gives the invented landscapes sea, beach and rock as well", () => {
    const coast = new RoadPath(line("coast"));
    const alpine = new RoadPath(line("alpine"));
    expect(groundColour(coast, 100, -200)[1][3]).toBe(0);
    expect(groundColour(alpine, 100, 200)[1][2]).toBeGreaterThan(0.5);
    expect(groundColour(alpine, 100, 2)[1][1]).toBeGreaterThan(0.5);
  });

  it("tells the road shader how far each point is from the centre line", () => {
    const scene = new THREE.Scene();
    const kit = new SceneryKit();
    const streamer = new ChunkStreamer(scene, new RoadPath(line("meadow")), kit, { ahead: 250, density: 0.2, shadows: false });
    streamer.update(0, 1);
    const road = scene.children[0].children.find((child) => (child as THREE.Mesh).material === kit.road) as THREE.Mesh;
    const across = Array.from(road.geometry.getAttribute("uv").array as Float32Array).filter((_, i) => i % 2 === 0);
    expect(Math.min(...across)).toBeCloseTo(-3.2, 5);
    expect(Math.max(...across)).toBeCloseTo(3.2, 5);
    streamer.dispose();
    kit.dispose();
  });

  it("drops normal maps and three-way rock sampling on low graphics", () => {
    const pixel = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    expect(surface("ground", pixel, pixel, {}, true).defines).toHaveProperty("FINE");
    expect(surface("ground", pixel, pixel, {}, false).defines ?? {}).not.toHaveProperty("FINE");
    expect(new SceneryKit(false).ground.customProgramCacheKey()).toBe("ground:false");
  });

  it("blends the leaf edges on low graphics, where there is no multisampling for alpha to coverage", () => {
    expect(new SceneryKit(false).foliage.transparent).toBe(true);
    expect(new SceneryKit(true).foliage.transparent).toBe(false);
    const low = new SceneryKit(false);
    for (const part of Object.values(low)) if (part instanceof THREE.Material && part.alphaToCoverage) expect(part.transparent).toBe(true);
  });
});
