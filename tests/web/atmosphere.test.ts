import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { aerialFog, breathe } from "../../apps/web/src/world/atmosphere";
import { DAYLIGHT, SUN } from "../../apps/web/src/world/sky";

describe("daylight", () => {
  it("puts the sun where the bundled sky picture has it, well above the horizon", () => {
    expect(SUN.length()).toBeCloseTo(1, 5);
    expect(THREE.MathUtils.radToDeg(Math.asin(SUN.y))).toBeCloseTo(47.9, 0);
    expect(DAYLIGHT.sun).toBeGreaterThan(DAYLIGHT.sky);
  });
});

describe("aerial perspective", () => {
  const air = { sun: SUN, glow: new THREE.Color(1, 0.9, 0.8), falloff: 0.004, edge: 1650 };

  it("thins with height, glows towards the sun and hides the edge of the loaded world", () => {
    const { fragment, vertex } = aerialFog(air);
    expect(vertex).toContain("vFogRay");
    expect(fragment).toContain("0.00400");
    expect(fragment).toContain("smoothstep(1353.0, 1650.0, fogDistance)");
    expect(fragment).toContain("vec3(0.5547, 0.7415, 0.3775)");
  });

  it("keeps plain linear fog for scenes that use THREE.Fog", () => {
    breathe(air);
    expect(THREE.ShaderChunk.fog_fragment).toContain("smoothstep(fogNear, fogFar, vFogDepth)");
    expect(THREE.ShaderChunk.fog_pars_vertex).toContain("varying vec3 vFogRay");
  });
});
