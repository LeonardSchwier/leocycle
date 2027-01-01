import { describe, expect, it } from "vitest";
import { meadowClump, tree, tuft } from "../../apps/web/src/world/foliage";
import { ATLAS, BROAD, FROND, leafPixels, MEADOW, meadowCard, meadowPixels, NEEDLE, SOLID } from "../../apps/web/src/world/leaves";
import { blot } from "../../apps/web/src/world/texture";
import { swaying } from "../../apps/web/src/world/materials";

const alphaAt = (pixels: Uint8Array, u: number, v: number) => pixels[(Math.floor(v * ATLAS.height) * ATLAS.width + Math.floor(u * ATLAS.width)) * 4 + 3];

describe("leaf atlas", () => {
  const pixels = leafPixels();

  it("has an opaque corner for trunks and inner crowns and see-through gaps between leaves", () => {
    expect(alphaAt(pixels, SOLID[0], SOLID[1])).toBe(255);
    for (const [u0, v0, u1, v1] of [BROAD, NEEDLE, FROND]) {
      const covered = Array.from({ length: 400 }, (_, i) => alphaAt(pixels, u0 + ((i % 20) / 20) * (u1 - u0), v0 + (Math.floor(i / 20) / 20) * (v1 - v0)) > 0).filter(Boolean).length;
      expect(covered).toBeGreaterThan(60);
      expect(covered).toBeLessThan(340);
    }
  });

  it("is the same on every start", () => {
    expect(leafPixels()).toEqual(pixels);
  });

  it("paints a conifer branch that is wide near the trunk and ends in a point", () => {
    const [u0, v0, u1, v1] = FROND;
    const row = (share: number) => {
      const painted = Array.from({ length: 120 }, (_, i) => i).filter((i) => alphaAt(pixels, u0 + ((i + 0.5) / 120) * (u1 - u0), v0 + share * (v1 - v0)) > 0);
      return painted.length ? (painted[painted.length - 1] - painted[0]) / 120 : 0;
    };
    const width = (from: number, to: number) => Math.max(...Array.from({ length: 12 }, (_, i) => row(from + ((to - from) * i) / 11)));
    expect(width(0.25, 0.5)).toBeGreaterThan(0.7);
    expect(width(0.25, 0.5)).toBeGreaterThan(width(0.88, 0.94) * 2);
    expect(width(0.96, 0.99)).toBeLessThan(0.3);
  });

  it("keeps the opaque corner opaque in the smaller copies of the picture", () => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expect(pixels[(y * ATLAS.width + x) * 4 + 3]).toBe(255);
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

  it("gives pines needle sprays", () => {
    const uv = tree("pine", true).getAttribute("uv");
    expect(Array.from({ length: uv.count }, (_, i) => i).some((i) => uv.getX(i) > NEEDLE[0] - 1e-6 && uv.getY(i) < NEEDLE[3] + 1e-6 && uv.getY(i) > NEEDLE[1] - 1e-6)).toBe(true);
  });

  it("maps the broad end of each drooping spruce frond to the trunk", () => {
    expect(swaying(0.02, 1, true).map?.flipY).toBe(false);
    for (const near of [true, false]) {
      const geometry = tree("spruce", near);
      const uv = geometry.getAttribute("uv");
      const position = geometry.getAttribute("position");
      let branches = 0;
      for (let i = 0; i < uv.count; i += 3) {
        if (uv.getY(i) < FROND[1] - 1e-6) continue;
        const vertices = [i, i + 1, i + 2].sort((a, b) => position.getY(b) - position.getY(a));
        expect(uv.getY(vertices[0])).toBeLessThan(uv.getY(vertices[2]));
        branches++;
      }
      expect(branches).toBeGreaterThan(0);
    }
  });

  it("builds spruces from tiers of drooping branches that narrow towards the top", () => {
    const [near, far] = [tree("spruce", true), tree("spruce", false)];
    const tips = (geometry: typeof near) => {
      const [uv, position] = [geometry.getAttribute("uv"), geometry.getAttribute("position")];
      return Array.from({ length: uv.count }, (_, i) => i)
        .filter((i) => uv.getX(i) > FROND[0] - 1e-6 && uv.getY(i) > FROND[3] - 0.06 && uv.getY(i) < FROND[3] + 1e-6)
        .map((i) => ({ y: position.getY(i), reach: Math.hypot(position.getX(i), position.getZ(i)) }));
    };
    const ends = tips(near);
    expect(ends.length).toBeGreaterThan(150);
    const widest = (from: number, to: number) => Math.max(...ends.filter((p) => p.y >= from && p.y < to).map((p) => p.reach));
    expect(widest(0, 3)).toBeGreaterThan(widest(6, 12) * 1.5);
    expect(tips(far).length).toBeGreaterThan(40);
    expect(far.getAttribute("position").count).toBeLessThan(near.getAttribute("position").count / 2);
  });

  it("lights both sides of a leaf card in one pass, also where the cards are blended", () => {
    expect(swaying(0.02, 1, true).forceSinglePass).toBe(true);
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

describe("shade under trees", () => {
  it("is a soft round blot: dark in the middle, gone at the rim", () => {
    const { data, width } = blot().image as { data: Uint8Array; width: number };
    const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
    expect(alpha(width / 2, width / 2)).toBeGreaterThan(240);
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(1, width / 2)).toBeLessThan(20);
    expect(alpha(width / 4, width / 2)).toBeGreaterThan(alpha(width / 8, width / 2));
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
