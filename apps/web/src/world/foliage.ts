import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BROAD, FROND, NEEDLE, SOLID } from "./leaves";
import { seeded } from "./path";

type Triple = [number, number, number];

function coloured(positions: number[], normals: number[], colours: number[], uvs: number[] = []): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  const count = positions.length / 3;
  const filled = uvs.length ? uvs : Array.from({ length: count * 2 }, (_, i) => SOLID[i % 2]);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(filled, 2));
  return geometry;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

function wood(bottom: number, top: number, from: Triple, to: Triple, hex: number, flare = 0, near = true): THREE.BufferGeometry {
  const direction = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const length = direction.length();
  const cylinder = new THREE.CylinderGeometry(top, bottom, length, near ? 9 : 6, near ? 4 : 1, true);
  cylinder.translate(0, length / 2, 0);
  const shape = cylinder.getAttribute("position");
  const colours: number[] = [];
  const colour = new THREE.Color(hex);
  const shade = new THREE.Color();
  for (let i = 0; i < shape.count; i++) {
    const [x, y, z] = [shape.getX(i), shape.getY(i), shape.getZ(i)];
    const rise = y / length;
    const swell = 1 + flare * Math.max(1 - rise * 5, 0) ** 2;
    shape.setXYZ(i, x * swell, y, z * swell);
    const angle = Math.atan2(x, z);
    const furrow = 0.86 + 0.14 * Math.abs(Math.sin(angle * 4.5 + rise * 2));
    const north = 1 - 0.18 * Math.max(Math.cos(angle), 0) * (1 - rise);
    shade.copy(colour).multiplyScalar((0.72 + 0.36 * rise) * furrow * north);
    colours.push(shade.r, shade.g, shade.b);
  }
  cylinder.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  cylinder.computeVertexNormals();
  cylinder.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  cylinder.translate(...from);
  const flat = cylinder.toNonIndexed();
  cylinder.dispose();
  const count = flat.getAttribute("position").count;
  flat.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: count * 2 }, (_, i) => SOLID[i % 2]), 2));
  return flat;
}

function limbs(from: Triple, tips: Triple[], radius: number, hex: number): THREE.BufferGeometry[] {
  return tips.map((tip) => wood(radius, radius * 0.35, from, [from[0] + (tip[0] - from[0]) * 0.85, from[1] + (tip[1] - from[1]) * 0.85, from[2] + (tip[2] - from[2]) * 0.85], hex));
}

function cards(centre: Triple, radii: Triple, hex: number, seed: number, count: number, region: [number, number, number, number], size: number): THREE.BufferGeometry {
  const random = seeded(seed * 31 + 7);
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const base = new THREE.Color(hex);
  const middle = new THREE.Vector3(...centre);
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  const [u0, v0, u1, v1] = region;
  for (let i = 0; i < count; i++) {
    const unit = new THREE.Vector3(random() * 2 - 1, random() * 1.6 - 0.6, random() * 2 - 1).normalize();
    const depth = 0.55 + 0.45 * Math.sqrt(random());
    const at = new THREE.Vector3(unit.x * radii[0] * depth, unit.y * radii[1] * depth, unit.z * radii[2] * depth).add(middle);
    const facing = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.0).add(unit).normalize();
    const side = new THREE.Vector3().crossVectors(facing, Math.abs(facing.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const turn = random() * Math.PI * 2;
    side.applyAxisAngle(facing, turn);
    const up = new THREE.Vector3().crossVectors(side, facing).normalize();
    const half = size * (0.75 + 0.5 * random()) * 0.5;
    const normal = at.clone().sub(middle).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
    const shade = (0.74 + 0.26 * depth) * (0.9 + 0.2 * random()) * (0.7 + 0.36 * (unit.y * 0.5 + 0.5));
    for (const [a, b] of corner) {
      const point = at.clone().addScaledVector(side, a * half).addScaledVector(up, b * half);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      colours.push(base.r * shade, base.g * shade, base.b * shade);
      uvs.push(a < 0 ? u0 : u1, b < 0 ? v0 : v1);
    }
  }
  return coloured(positions, normals, colours, uvs);
}

function clump(centre: Triple, radii: Triple, hex: number, seed: number, detail: number, leaves: number, needles = false): THREE.BufferGeometry {
  if (leaves) {
    const inner = clump(centre, [radii[0] * 0.72, radii[1] * 0.72, radii[2] * 0.72], new THREE.Color(hex).multiplyScalar(0.62).getHex(), seed, detail, 0);
    const area = radii[0] * radii[2] + radii[1] * (radii[0] + radii[2]);
    const size = (Math.min(...radii) * (needles ? 1.25 : 1.05) + 0.35) / Math.sqrt(leaves);
    const leafy = cards(centre, radii, hex, seed, Math.round(area * (needles ? 7 : 5.5) * leaves), needles ? NEEDLE : BROAD, size);
    return merge([inner, leafy]);
  }
  const random = seeded(seed);
  const source = new THREE.IcosahedronGeometry(1, detail);
  const shape = source.getAttribute("position");
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const base = new THREE.Color(hex);
  const colour = new THREE.Color();
  const lumpy = (x: number, y: number, z: number) => 1 + 0.2 * Math.sin(x * 5.1 + seed) * Math.sin(y * 4.3 + seed * 2) + 0.16 * Math.sin(z * 6.7 + x * 3.9);
  const push = (unit: THREE.Vector3, point: THREE.Vector3, shade: number) => {
    positions.push(point.x, point.y, point.z);
    const normal = unit.clone().add(new THREE.Vector3(0, 0.45, 0)).normalize();
    normals.push(normal.x, normal.y, normal.z);
    colour.copy(base).multiplyScalar(shade).toArray(colours, colours.length);
  };
  const surface = (unit: THREE.Vector3, out: number) => {
    const reach = lumpy(unit.x, unit.y, unit.z) * out;
    return new THREE.Vector3(centre[0] + unit.x * radii[0] * reach, centre[1] + unit.y * radii[1] * reach, centre[2] + unit.z * radii[2] * reach);
  };
  for (let i = 0; i < shape.count; i++) {
    const unit = new THREE.Vector3().fromBufferAttribute(shape, i).normalize();
    push(unit, surface(unit, 1), 0.72 + 0.38 * (unit.y * 0.5 + 0.5) + 0.12 * Math.sin(unit.x * 9 + unit.z * 7));
  }
  const size = Math.min(...radii) * 0.3;
  for (let i = 0; i < leaves; i++) {
    const unit = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    const middle = surface(unit, 1.04);
    const shade = 0.8 + 0.45 * random();
    const corners = [0, 1, 2].map(() => middle.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(size * 2.4)));
    for (const order of [[0, 1, 2], [0, 2, 1]]) order.forEach((k) => push(unit, corners[k], shade));
  }
  source.dispose();
  return coloured(positions, normals, colours);
}

function skirt(y: number, radius: number, height: number, hex: number, seed: number, points: number): THREE.BufferGeometry {
  const random = seeded(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const base = new THREE.Color(hex);
  const colour = new THREE.Color();
  const rim = Array.from({ length: points }, (_, i) => {
    const angle = ((i + random() * 0.35) / points) * Math.PI * 2;
    const reach = radius * (i % 2 ? 0.66 : 1) * (0.9 + 0.2 * random());
    return new THREE.Vector3(Math.cos(angle) * reach, y - (i % 2 ? 0 : height * 0.14), Math.sin(angle) * reach);
  });
  const tip = new THREE.Vector3(0, y + height, 0);
  const push = (point: THREE.Vector3, shade: number) => {
    positions.push(point.x, point.y, point.z);
    const normal = new THREE.Vector3(point.x, radius * 0.9, point.z).normalize();
    normals.push(normal.x, normal.y, normal.z);
    colour.copy(base).multiplyScalar(shade).toArray(colours, colours.length);
  };
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % points];
    push(tip, 1.18);
    push(b, 0.86 + 0.2 * random());
    push(a, 0.86 + 0.2 * random());
  });
  return coloured(positions, normals, colours);
}

function fronds(height: number, tiers: number, near: boolean, hex: number, seed: number, spread: number): THREE.BufferGeometry {
  const random = seeded(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const base = new THREE.Color(hex);
  const [u0, v0, u1, v1] = FROND;
  const foot = 2.4;
  for (let i = 0; i < tiers; i++) {
    const share = i / (tiers - 1);
    const y = foot + share * (height - foot);
    const reach = (2.05 * (1 - share) ** 0.9 + 0.32) * spread;
    const count = Math.max(Math.round((near ? 10 : 6) - share * (near ? 4 : 2)), 4);
    const droop = 0.8 + share * 1.1;
    const start = random() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const angle = start + ((k + (random() - 0.5) * 0.4) / count) * Math.PI * 2;
      const long = reach * (0.75 + 0.5 * random());
      const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const across = new THREE.Vector3(-out.z, 0, out.x);
      const wide = long * Math.tan(Math.PI / count) * 1.35;
      const normal = out.clone().multiplyScalar(0.75).add(new THREE.Vector3(0, 0.66, 0)).normalize();
      const light = (0.72 + 0.34 * share) * (0.9 + 0.2 * random());
      const lift = (random() - 0.5) * 0.3;
      for (const [t, side] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) {
        const point = new THREE.Vector3(out.x * long * t, y + lift - droop * long * t, out.z * long * t).addScaledVector(across, side * wide * (0.35 + 0.65 * t));
        const shade = light * (0.7 + 0.4 * t);
        positions.push(point.x, point.y, point.z);
        normals.push(normal.x, normal.y, normal.z);
        colours.push(base.r * shade, base.g * shade, base.b * shade);
        uvs.push(side < 0 ? u0 : u1, v1 - (v1 - v0) * t * 0.9);
      }
    }
  }
  return coloured(positions, normals, colours, uvs);
}

export function patchiness(x: number, z: number): number {
  const wave = Math.sin(x * 0.083 + Math.cos(z * 0.031) * 2.1) * Math.cos(z * 0.071 + Math.sin(x * 0.027) * 1.7);
  return Math.max(-1, Math.min(1, wave * 1.3 + 0.35 * Math.sin((x + z) * 0.19)));
}

export function leafTint(brightness: number, hue: number): THREE.Color {
  const shift = Math.max(-1, Math.min(1, hue));
  return new THREE.Color(brightness * (1.14 + 0.26 * shift), brightness * (1 + 0.02 * shift), brightness * (1.02 - 0.23 * shift));
}

export type Foliage = "pine" | "spruce" | "oak" | "olive" | "scots" | "bush" | "cypress";

export function tree(kind: Foliage, near: boolean, variant = 0): THREE.BufferGeometry {
  const detail = near ? 1 : 0;
  const leaves = near ? 1 : 0.42;
  const parts: THREE.BufferGeometry[] = [];
  const needles = kind === "pine" || kind === "scots" || kind === "cypress";
  const vary = seeded(kind.length * 97 + variant * 13);
  const shift = (amount: number) => (variant ? (vary() - 0.5) * 2 * amount : 0);
  const crown = (centre: Triple, radii: Triple, hex: number, seed: number) => {
    const moved: Triple = [centre[0] + shift(0.7), centre[1] + shift(0.5), centre[2] + shift(0.7)];
    const grown = radii.map((radius) => radius * (1 + shift(0.22))) as Triple;
    parts.push(clump(moved, grown, hex, seed + variant * 101, detail, leaves, needles));
  };
  if (kind === "spruce") {
    const height = 9 + variant * 1.4;
    const spread = variant ? 0.84 : 1;
    parts.push(wood(0.24, 0.05, [0, 0, 0], [0, height - 0.6, 0], 0x4a3f36, near ? 0.4 : 0, near));
    parts.push(skirt(1.5, 0.6 * spread, height - 2.2, 0x1c3a2a, 11 + variant, near ? 8 : 5));
    parts.push(fronds(height, near ? 14 + variant : 8, near, 0x3f7550, 17 + variant * 7, spread));
  } else if (kind === "pine") {
    parts.push(wood(0.3, 0.2, [0, 0, 0], [0.35, 2.8, 0], 0x665b50, near ? 0.5 : 0, near), wood(0.2, 0.1, [0.35, 2.8, 0], [-0.5, 4.2, 0.3], 0x665b50, 0, near));
    crown([0.5, 4.9, 0], [2.4, 1.1, 2.3], 0x3f6b35, 3);
    crown([-1.1, 4.4, 0.6], [1.5, 0.8, 1.4], 0x4a7639, 5);
    if (near) {
      crown([0, 5.6, -0.5], [1.6, 0.85, 1.5], 0x4f7c3b, 7);
      crown([1.9, 4.5, 0.9], [1.2, 0.65, 1.1], 0x44713a, 8);
      parts.push(...limbs([0.35, 2.8, 0], [[1.9, 4.4, 0.9], [0.5, 4.7, 0], [0, 5.3, -0.5]], 0.1, 0x665b50));
    }
  } else if (kind === "scots") {
    parts.push(wood(0.26, 0.12, [0, 0, 0], [0.1, 7.2, 0], 0x8a6a52, near ? 0.45 : 0, near));
    if (near) parts.push(...limbs([0.08, 6.0, 0], [[-0.6, 6.6, 0.4], [0.7, 6.9, -0.5], [0.3, 7.7, 0.4]], 0.07, 0x7a6250));
    crown([0.2, 7.9, 0], [1.9, 1.2, 1.8], 0x31573b, 13);
    crown([-0.6, 6.6, 0.4], [1.2, 0.75, 1.2], 0x2c5036, 17);
    if (near) crown([0.7, 6.9, -0.5], [1.1, 0.7, 1.1], 0x39603f, 19);
  } else if (kind === "cypress") {
    parts.push(wood(0.2, 0.12, [0, 0, 0], [0, 1.2, 0], 0x554a3c, 0, near));
    crown([0, 4.4, 0], [0.85, 3.7, 0.85], 0x2e4a32, 59);
    if (near) crown([0.1, 6.9, 0.05], [0.5, 1.4, 0.5], 0x35553a, 61);
  } else if (kind === "olive") {
    parts.push(wood(0.4, 0.24, [0, 0, 0], [0.2, 1.2, 0.1], 0x6f665a, near ? 0.6 : 0, near), wood(0.2, 0.1, [0.2, 1.2, 0.1], [-0.7, 2.1, 0], 0x6f665a, 0, near), wood(0.18, 0.08, [0.2, 1.2, 0.1], [0.9, 2.2, 0.2], 0x6f665a, 0, near));
    crown([-0.8, 2.5, 0], [1.2, 0.9, 1.2], 0x7d946c, 23);
    crown([0.9, 2.6, 0.2], [1.3, 0.95, 1.2], 0x8aa078, 29);
    if (near) crown([0, 3.1, -0.3], [1.1, 0.8, 1.1], 0x93a781, 31);
  } else if (kind === "bush") {
    crown([0, 0.5, 0], [0.95, 0.7, 0.85], 0x4f8238, 37);
    if (near) crown([0.65, 0.35, 0.3], [0.6, 0.5, 0.6], 0x5d913f, 41);
  } else {
    parts.push(wood(0.31, 0.16, [0, 0, 0], [0.1, 3.4, 0.05], 0x4d473d, near ? 0.8 : 0, near));
    crown([0, 5, 0], [2.3, 2, 2.3], 0x4b8636, 43);
    crown([1.4, 4, 0.5], [1.5, 1.3, 1.5], 0x57923c, 47);
    if (near) {
      crown([-1.3, 4.3, -0.4], [1.5, 1.3, 1.5], 0x437c32, 53);
      crown([0.5, 6.1, 1.0], [1.3, 1.0, 1.2], 0x52903a, 54);
      crown([-0.5, 3.9, 1.5], [1.1, 0.9, 1.1], 0x467f34, 55);
      if (variant) crown([1.9, 5.3, -0.9], [1.2, 1.1, 1.1], 0x4a8838, 56);
      parts.push(...limbs([0.1, 3.0, 0.05], [[1.4, 4, 0.5], [-1.3, 4.3, -0.4], [0.5, 5.9, 1.0], [-0.5, 3.9, 1.5], [0, 5.4, -0.6]], 0.12, 0x4d473d));
    }
  }
  return merge(parts);
}

export function tuft(bloom: boolean): THREE.BufferGeometry {
  const random = seeded(bloom ? 61 : 59);
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const triangle = (corners: Triple[], shades: number[]) => {
    for (const order of [[0, 1, 2], [0, 2, 1]]) {
      for (const k of order) {
        positions.push(...corners[k]);
        normals.push(0, 1, 0);
        colours.push(shades[k], shades[k], shades[k]);
      }
    }
  };
  const blade = (x: number, z: number, height: number, lean: number, turn: number, width: number) => {
    const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
    const at = (t: number, side: number): Triple => [x + dx * lean * t * t - dz * side * width * (1 - t), height * t * (1 - 0.25 * lean * t), z + dz * lean * t * t + dx * side * width * (1 - t)];
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      const [t0, t1] = [k / steps, (k + 1) / steps];
      const [s0, s1] = [0.35 + 0.7 * t0, 0.35 + 0.7 * t1];
      triangle([at(t0, -1), at(t0, 1), at(t1, -1)], [s0, s0, s1]);
      if (k < steps - 1) triangle([at(t0, 1), at(t1, 1), at(t1, -1)], [s0, s1, s1]);
    }
  };
  for (let i = 0; i < (bloom ? 4 : 22); i++) {
    const [x, z] = [(random() - 0.5) * 0.5, (random() - 0.5) * 0.5];
    const height = 0.14 + random() * 0.2;
    const [lx, lz] = [(random() - 0.5) * 0.16, (random() - 0.5) * 0.16];
    if (bloom) {
      const y = height + 0.06;
      triangle([[x - 0.022, y, z - 0.018], [x + 0.022, y, z - 0.018], [x, y + 0.012, z + 0.022]], [1, 1, 1]);
      triangle([[x - 0.004, 0, z], [x + 0.004, 0, z], [x, y, z]], [0.25, 0.25, 0.3]);
    } else blade(x, z, height * 1.15, Math.hypot(lx, lz) * 0.9 + 0.03, Math.atan2(lz, lx), 0.012 + random() * 0.01);
  }
  return coloured(positions, normals, colours);
}

export function meadowClump(root = 0.78): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const [width, height] = [0.7, 0.36];
  for (let i = 0; i < 3; i++) {
    const turn = (i / 3) * Math.PI + 0.3;
    const [dx, dz] = [Math.cos(turn) * width * 0.5, Math.sin(turn) * width * 0.5];
    const corners: [Triple, number, number][] = [
      [[-dx, 0, -dz], 0, 0],
      [[dx, 0, dz], 1, 0],
      [[dx, height, dz], 1, 1],
      [[-dx, height, -dz], 0, 1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [at, u, v] = corners[k];
      positions.push(...at);
      normals.push(0, 1, 0);
      colours.push(root + (1 - root) * v, root + (1 - root) * v, root + (1 - root) * v);
      uvs.push(u, v);
    }
  }
  return coloured(positions, normals, colours, uvs);
}
