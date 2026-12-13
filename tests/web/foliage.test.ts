import { describe, expect, it } from "vitest";
import { meadowClump, tree, tuft } from "../../apps/web/src/world/foliage";
import { ATLAS, BROAD, leafPixels, MEADOW, meadowCard, meadowPixels, NEEDLE, SOLID } from "../../apps/web/src/world/leaves";
import { swaying } from "../../apps/web/src/world/materials";

const alphaAt = (pixels: Uint8Array, u: number, v: number) => pixels[(Math.floor(v * ATLAS.height) * ATLAS.width + Math.floor(u * ATLAS.width)) * 4 + 3];

describe("leaf atlas", () => {
  const pixels = leafPixels();

  it("has an opaque corner for trunks and inner crowns and see-through gaps between leaves", () => {
    expect(alphaAt(pixels, SOLID[0], SOLID[1])).toBe(255);
    for (const [u0, v0, u1, v1] of [BROAD, NEEDLE]) {
      const covered = Array.from({ length: 400 }, (_, i) => alphaAt(pixels, u0 + ((i % 20) / 20) * (u1 - u0), v0 + (Math.floor(i / 20) / 20) * (v1 - v0)) > 0).filter(Boolean).length;
      expect(covered).toBeGreaterThan(60);
      expect(covered).toBeLessThan(340);
    }
  });

  it("is the same on every start", () => {
    expect(leafPixels()).toEqual(pixels);
  });
});

describe("trees", () => {
  it("build crowns from leaf cards near the road and fewer, larger cards far away", () => {
    const near = tree("oak", true);
    const far = tree("oak", false);
    const uv = near.getAttribute("uv");
    const onLeaves = Array.from({ length: uv.count }, (_, i) => uv.getX(i)).filter((u) => u > BROAD[0] - 1e-6 && u < BROAD[2] + 1e-6 && u !== SOLID[0]).length;
    expect(onLeaves).toBeGreaterThan(300);
    expect(far.getAttribute("position").count).toBeLessThan(near.getAttribute("position").count / 2);
    expect(far.getAttribute("uv").count).toBe(far.getAttribute("position").count);
  });

  it("gives conifers needle sprays", () => {
    const uv = tree("spruce", true).getAttribute("uv");
    expect(Array.from({ length: uv.count }, (_, i) => uv.getX(i)).some((u) => u > NEEDLE[0] - 1e-6 && u < NEEDLE[2] + 1e-6)).toBe(true);
  });

  it("cuts the leaves out of the atlas and keeps both sides lit the same", () => {
    const leafy = swaying(0.02, 1, true);
    expect(leafy.alphaTest).toBeGreaterThan(0);
    expect(leafy.map).not.toBeNull();
    expect(swaying(0.2, 0.04).map).toBeNull();
  });

  it("bends grass blades and darkens them towards the root", () => {
    const blades = tuft(false);
    const colour = blades.getAttribute("color");
    const position = blades.getAttribute("position");
    const root = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getY(i) === 0);
    const tip = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getY(i) > 0.15);
    expect(Math.max(...root.map((i) => colour.getX(i)))).toBeLessThan(Math.min(...tip.map((i) => colour.getX(i))));
  });
});

describe("meadow", () => {
  const pixels = meadowPixels();
  const alpha = (x: number, y: number) => pixels[(y * MEADOW.width + x) * 4 + 3];

  it("paints blades that are dense at the root and thin out towards the tips and the card edges", () => {
    const covered = (row: number, from: number, to: number) => Array.from({ length: to - from }, (_, i) => alpha(from + i, row) > 0).filter(Boolean).length / (to - from);
    expect(covered(2, 64, 192)).toBeGreaterThan(0.8);
    expect(covered(MEADOW.height - 4, 0, MEADOW.width)).toBeLessThan(0.2);
    expect(covered(MEADOW.height / 2, 0, 24)).toBeLessThan(covered(MEADOW.height / 2, 104, 152));
    expect(meadowPixels()).toEqual(pixels);
  });

  it("stands three crossed cards on the ground, lit like the ground below them", () => {
    const clump = meadowClump();
    const position = clump.getAttribute("position");
    const normal = clump.getAttribute("normal");
    expect(position.count).toBe(18);
    expect(Math.min(...Array.from({ length: position.count }, (_, i) => position.getY(i)))).toBe(0);
    expect(Array.from({ length: normal.count }, (_, i) => normal.getY(i)).every((y) => y === 1)).toBe(true);
  });

  it("fades the grass out with distance from the camera", () => {
    const grass = swaying(0.3, 0, meadowCard(), 60);
    expect(grass.defines?.FADE).toBe("60.0");
    expect(grass.alphaToCoverage).toBe(true);
  });
});
