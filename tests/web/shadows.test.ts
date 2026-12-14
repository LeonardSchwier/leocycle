import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SUN } from "../../apps/web/src/world/sky";
import { QUALITY, SHADOW, shadowCentre } from "../../apps/web/src/world/world";

describe("sun shadow fit", () => {
  it("puts the shadow area ahead of the rider, where the camera looks", () => {
    const centre = shadowCentre(new THREE.Vector3(100, 5, 200), new THREE.Vector3(0, 0, 1), 0);
    expect(centre.z - 200).toBeCloseTo(SHADOW.ahead);
    expect(SHADOW.ahead).toBeLessThan(SHADOW.half);
  });

  it("moves the shadow area only in whole shadow-map texels, so edges do not crawl", () => {
    const size = QUALITY.auto.shadow;
    const texel = (SHADOW.half * 2) / size;
    const right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize();
    const up = SUN.clone().cross(right).normalize();
    const forward = new THREE.Vector3(0.6, 0, 0.8);
    for (let step = 0; step < 50; step++) {
      const centre = shadowCentre(new THREE.Vector3(step * 0.0137, 0, step * 0.031), forward, size);
      for (const axis of [right, up]) {
        const units = centre.dot(axis) / texel;
        expect(Math.abs(units - Math.round(units))).toBeLessThan(1e-6);
      }
    }
  });

  it("keeps shadows finer than 1.5 cm per texel on Automatic", () => {
    expect((SHADOW.half * 2) / QUALITY.auto.shadow).toBeLessThan(0.015);
  });
});
