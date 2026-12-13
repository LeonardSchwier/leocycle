import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { reach } from "../../apps/web/src/world/cyclist";

describe("rider joints", () => {
  it("keep both bones at their length and bend towards the pole", () => {
    const shoulder = new THREE.Vector3(0.172, 1.285, 0.24);
    const wrist = new THREE.Vector3(0.198, 0.985, 0.56);
    const elbow = reach(shoulder, wrist, 0.29, 0.26, new THREE.Vector3(0.22, -0.4, -0.8));
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(0.29, 5);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.26, 5);
    const middle = shoulder.clone().lerp(wrist, 0.5);
    expect(elbow.z).toBeLessThan(middle.z);
  });

  it("stretch a leg straight when the pedal is out of reach", () => {
    const hip = new THREE.Vector3(0, 1, 0);
    const knee = reach(hip, new THREE.Vector3(0, -1, 0), 0.45, 0.45, new THREE.Vector3(0, 0, 1));
    expect(knee.distanceTo(hip)).toBeCloseTo(0.45, 5);
    expect(Math.abs(knee.z)).toBeLessThan(0.03);
  });
});
