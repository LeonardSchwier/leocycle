import * as THREE from "three";
import type { RouteDetail } from "../api/types";

export const SEA_DEPTH = 6;

export function wrap(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export function shortestDelta(from: number, to: number, length: number): number {
  return wrap(to - from + length / 2, length) - length / 2;
}

const SWING = 2;
const SWING_ANGLE = 0.45;
const LEAD = 25;

interface Turn {
  start: number;
  span: number;
  middle: THREE.Vector3;
  forward: THREE.Vector3;
  side: THREE.Vector3;
  half: number;
  loop: number;
  straight: number;
  length: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
}

export function keyhole(half: number, along: number): { x: number; y: number; dx: number; dy: number } {
  const loop = (half + SWING * (1 - Math.cos(SWING_ANGLE))) / Math.cos(SWING_ANGLE);
  const swing = SWING * SWING_ANGLE;
  const total = 2 * swing + loop * (Math.PI + 2 * SWING_ANGLE);
  const at = Math.min(Math.max(along, 0), total);
  if (at > total - swing) {
    const mirrored = keyhole(half, total - at);
    return { x: -mirrored.x, y: mirrored.y, dx: mirrored.dx, dy: -mirrored.dy };
  }
  if (at <= swing) {
    const angle = at / SWING;
    return { x: half + SWING - SWING * Math.cos(angle), y: SWING * Math.sin(angle), dx: Math.sin(angle), dy: Math.cos(angle) };
  }
  const angle = (at - swing) / loop - SWING_ANGLE;
  const centre = (SWING + loop) * Math.sin(SWING_ANGLE);
  return { x: loop * Math.cos(angle), y: centre + loop * Math.sin(angle), dx: -Math.sin(angle), dy: Math.cos(angle) };
}

export function keyholeLength(half: number): number {
  const loop = (half + SWING * (1 - Math.cos(SWING_ANGLE))) / Math.cos(SWING_ANGLE);
  return 2 * SWING * SWING_ANGLE + loop * (Math.PI + 2 * SWING_ANGLE);
}

export function keyholeReach(half: number): number {
  const loop = (half + SWING * (1 - Math.cos(SWING_ANGLE))) / Math.cos(SWING_ANGLE);
  return (SWING + loop) * Math.sin(SWING_ANGLE) + loop;
}

export class RoadPath {
  readonly length: number;
  readonly lowest: number;
  readonly oneWay: boolean;
  private turns: Turn[] = [];

  constructor(readonly route: RouteDetail) {
    this.length = route.length_m;
    this.lowest = Math.min(...route.y);
    this.oneWay = route.kind === "one_way";
    if (route.kind === "out_and_back") this.findTurns();
  }

  private findTurns() {
    const { x, z, spacing_m } = this.route;
    const count = x.length;
    const at = (i: number) => new THREE.Vector3(x[((i % count) + count) % count], 0, z[((i % count) + count) % count]);
    for (let i = 0; i < count; i++) {
      const [before, end, back, after] = [at(i - 1), at(i), at(i + 4), at(i + 5)];
      if (end.distanceTo(back) > 6) continue;
      const out = end.clone().sub(before).normalize();
      const home = after.clone().sub(back).normalize();
      if (out.dot(home) > -0.9) continue;
      if (at(i - 8).distanceTo(at(i + 12)) > 8 || at(i - 16).distanceTo(at(i + 20)) > 10) continue;
      const lead = Math.max(keyholeReach(end.distanceTo(back) / 2) - 0.5, 0);
      const straight = Math.max(LEAD - lead, 0);
      const start = this.clamp(i * spacing_m - LEAD);
      const span = 4 * spacing_m + 2 * LEAD;
      const from = this.point(start + straight);
      const to = this.point(start + span - straight);
      const forward = this.tangent(start + straight).sub(this.tangent(start + span - straight)).setY(0).normalize();
      const across = from.clone().sub(to).setY(0);
      const side = across.clone().addScaledVector(forward, -across.dot(forward)).normalize();
      const half = Math.max(across.dot(side) / 2, 0.5);
      const length = 2 * straight + keyholeLength(half);
      this.turns.push({ start, span, middle: from.clone().add(to).multiplyScalar(0.5), forward, side, half, loop: Math.min(Math.max(span / length - 1, -0.9), 0.9), straight, length, from, to });
    }
  }

  pose(distance: number, lateral: number, position = new THREE.Vector3(), heading = new THREE.Vector3()): THREE.Vector3 {
    for (const turn of this.turns) {
      const into = wrap(distance - turn.start, this.length);
      if (into >= turn.span) continue;
      const share = into / turn.span;
      const eased = share + (turn.loop * Math.sin(2 * Math.PI * share)) / (2 * Math.PI);
      const along = eased * turn.length;
      const bend = keyholeLength(turn.half);
      if (along < turn.straight || along > turn.straight + bend) {
        const on = along < turn.straight ? turn.start + along : turn.start + turn.span - (turn.length - along);
        this.tangent(on, heading);
        return this.offset(on, lateral, position);
      }
      const progress = (along - turn.straight) / bend;
      const ideal = (at: number) => {
        const point = keyhole(turn.half, at);
        return turn.middle.clone().addScaledVector(turn.side, point.x).addScaledVector(turn.forward, point.y);
      };
      const curve = keyhole(turn.half, along - turn.straight);
      position.copy(turn.middle).addScaledVector(turn.side, curve.x).addScaledVector(turn.forward, curve.y);
      position.addScaledVector(turn.from.clone().sub(ideal(0)), 1 - progress).addScaledVector(turn.to.clone().sub(ideal(bend)), progress);
      position.y = turn.from.y + (turn.to.y - turn.from.y) * progress;
      heading.copy(turn.side).multiplyScalar(curve.dx).addScaledVector(turn.forward, curve.dy).normalize();
      return position.set(position.x - heading.z * lateral, position.y, position.z + heading.x * lateral);
    }
    const beyond = this.oneWay ? distance - this.clamp(distance) : 0;
    this.tangent(distance - beyond, heading);
    return this.offset(distance - beyond, lateral, position).addScaledVector(heading, beyond);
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
