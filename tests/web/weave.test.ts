import { describe, expect, it } from "vitest";
import { knit, relief, twill, wrapping } from "../../apps/web/src/world/weave";

describe("fabric and carbon reliefs", () => {
  it("are unit normal maps that tile and are not flat", () => {
    for (const height of [knit, twill, wrapping]) {
      const pixels = relief(height, 2);
      const tilts = new Set<number>();
      for (let i = 0; i < pixels.length; i += 4) {
        const [x, y, z] = [0, 1, 2].map((k) => (pixels[i + k] - 128) / 127);
        expect(Math.hypot(x, y, z)).toBeCloseTo(1, 1);
        expect(z).toBeGreaterThan(0);
        tilts.add(pixels[i]);
      }
      expect(tilts.size).toBeGreaterThan(8);
      expect(height(0, 0.3)).toBeCloseTo(height(1, 0.3), 5);
    }
  });
});
