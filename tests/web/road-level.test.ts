import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { GroundHeight, level } from "../../apps/web/src/world/real";

const route = (id: string) => JSON.parse(gunzipSync(readFileSync(join(process.cwd(), `backend/leocycle/world/data/${id}.json.gz`))).toString());

function gap(road: number[], ridden: { x: number[]; y: number[]; z: number[] }, from: number, to: number): number {
  let worst = 0;
  for (let i = from; i < to; i++) {
    let [best, height] = [Infinity, 0];
    for (let r = 0; r < road.length; r += 3) {
      const away = Math.hypot(road[r] - ridden.x[i], road[r + 1] - ridden.z[i]);
      if (away < best) [best, height] = [away, road[r + 2]];
    }
    worst = Math.max(worst, Math.abs(height - ridden.y[i]));
  }
  return worst;
}

describe("road surface height", () => {
  const calobra = route("sa-calobra");
  const ramp = [440, 560] as const;

  it("puts the asphalt of Sa Calobra under the rider on the 12 % ramp at 2.5 km", () => {
    expect(gap(calobra.scenery.road, calobra, ...ramp)).toBeGreaterThan(2);
    expect(gap(level(calobra.scenery.road, calobra), calobra, ...ramp)).toBeLessThan(0.35);
  });

  it("keeps the asphalt above the ground there", () => {
    const ground = new GroundHeight(calobra.scenery.terrain.tiles);
    const road = level(calobra.scenery.road, calobra);
    for (let r = 0; r < road.length; r += 3) {
      const below = ground.at(road[r], road[r + 1]);
      if (below !== null && r / 3 > 220 && r / 3 < 300) expect(road[r + 2] + 0.05, `point ${r / 3}`).toBeGreaterThan(below);
    }
  });

  it("follows its own level where the route passes over itself", () => {
    const ridden = { x: [-20, -10, 0, 10, 20, 20, 0, 0, 0, 0, 0], y: [0, 0, 0, 0, 0, 6, 8, 8, 8, 8, 8], z: [0, 0, 0, 0, 0, -20, -20, -10, 0, 10, 20] };
    const road = [-10, 0, -0.5, 0, 0, -0.5, 10, 0, -0.5, 0, -10, 7, 0, 0, 7, 0, 10, 7];
    expect(level(road, ridden)).toEqual([-10, 0, 0, 0, 0, 0, 10, 0, 0, 0, -10, 8, 0, 0, 8, 0, 10, 8]);
  });
});
