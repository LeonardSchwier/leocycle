import * as THREE from "three";
import type { RouteDetail } from "../api/types";

export const SEA_DEPTH = 6;

export function wrap(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export function shortestDelta(from: number, to: number, length: number): number {
  return wrap(to - from + length / 2, length) - length / 2;
}

export class RoadPath {
  readonly length: number;
  readonly lowest: number;
  readonly oneWay: boolean;

  constructor(readonly route: RouteDetail) {
    this.length = route.length_m;
    this.lowest = Math.min(...route.y);
    this.oneWay = route.kind === "one_way";
  }

  clamp(distance: number): number {
    return this.oneWay ? Math.min(Math.max(distance, 0), this.length) : wrap(distance, this.length);
  }

  delta(from: number, to: number): number {
    return this.oneWay ? to - from : shortestDelta(from, to, this.length);
  }

  point(distance: number, out = new THREE.Vector3()): THREE.Vector3 {
    const { x, y, z, spacing_m } = this.route;
    const position = this.clamp(distance) / spacing_m;
    const index = this.oneWay ? Math.min(Math.floor(position), x.length - 1) : Math.floor(position) % x.length;
    const next = this.oneWay ? Math.min(index + 1, x.length - 1) : (index + 1) % x.length;
    const t = position - Math.floor(position);
    return out.set(x[index] + (x[next] - x[index]) * t, y[index] + (y[next] - y[index]) * t, z[index] + (z[next] - z[index]) * t);
  }

  tangent(distance: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.point(distance + 4)).sub(this.point(distance - 4)).normalize();
  }

  offset(distance: number, lateral: number, out = new THREE.Vector3()): THREE.Vector3 {
    const centre = this.point(distance);
    const ahead = this.tangent(distance);
    const flat = Math.hypot(ahead.x, ahead.z) || 1;
    return out.set(centre.x - (ahead.z / flat) * lateral, centre.y, centre.z + (ahead.x / flat) * lateral);
  }

  ground(distance: number, lateral: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.offset(distance, lateral, out);
    const away = Math.abs(lateral);
    const kind = this.biome(distance);
    if (kind === "coast" && lateral < -8) {
      out.y = Math.max(out.y - 0.08 - (away - 8) * 0.22, this.lowest - SEA_DEPTH);
      return out;
    }
    const weight = Math.min(Math.max((away - 8) / 80, 0), 1);
    const noise =
      Math.sin(out.x * 0.011 + 1.3) * Math.cos(out.z * 0.013) +
      0.5 * Math.sin((out.x + out.z) * 0.027) +
      0.25 * Math.sin((out.x - out.z) * 0.071);
    const rise = kind === "alpine" ? Math.max(away - 25, 0) * 0.16 : -Math.max(away - 100, 0) * 0.035;
    out.y += -0.08 + noise * (kind === "coast" ? 2 : 11) * weight + rise;
    return out;
  }

  biome(distance: number): RouteDetail["biomes"][number]["kind"] {
    const at = this.clamp(distance);
    let kind = this.route.biomes[0].kind;
    for (const entry of this.route.biomes) if (entry.from_m <= at) kind = entry.kind;
    return kind;
  }
}

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
