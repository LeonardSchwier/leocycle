import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoadPath, SEA_DEPTH, seeded } from "./path";
import { leafTint, meadowClump, patchiness, tree, tuft } from "./foliage";
import { meadowCard } from "./leaves";
import { surface, swaying } from "./materials";
import { blot, grain } from "./texture";

export const CHUNK_METRES = 250;
export const MEADOW_METRES = 60;
const LATERAL = [-300, -180, -100, -55, -28, -12, -6, -3.7, 3.7, 6, 12, 28, 55, 100, 180, 300];
const HALF_ROAD = 3.2;
const FAR_METRES = 60;
const TEXTURE_METRES = 7;

type Part = [THREE.BufferGeometry, number];

function painted(parts: Part[]): THREE.BufferGeometry {
  const coloured = parts.map(([geometry, hex]) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute("uv");
    const colour = new THREE.Color(hex);
    const count = flat.getAttribute("position").count;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colour.toArray(values, i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(values, 3));
    return flat;
  });
  const merged = mergeGeometries(coloured);
  coloured.forEach((geometry) => geometry.dispose());
  return merged;
}

export class SceneryKit {
  readonly grass = grain(5, 176, 0.6);
  readonly asphalt = grain(9, 172, 0.15);
  readonly smooth = grain(13, 0, 1);
  readonly blot = blot();
  readonly shade = new THREE.MeshBasicMaterial({ color: 0x0a1207, map: this.blot, transparent: true, opacity: 0.5, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  readonly patch = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  readonly foliage = swaying(0.018, 1, true);
  readonly blades = swaying(0.22, 0.04);
  readonly grassland = swaying(0.3, 0, meadowCard(), MEADOW_METRES);
  readonly ground: THREE.MeshStandardMaterial;
  readonly road: THREE.MeshStandardMaterial;
  readonly pine = tree("pine", true);
  readonly pineFar = tree("pine", false);
  readonly spruce = tree("spruce", true);
  readonly spruceFar = tree("spruce", false);
  readonly oak = tree("oak", true);
  readonly oakFar = tree("oak", false);
  readonly olive = tree("olive", true);
  readonly oliveFar = tree("olive", false);
  readonly cypress = tree("cypress", true);
  readonly cypressFar = tree("cypress", false);
  readonly scots = tree("scots", true);
  readonly scotsFar = tree("scots", false);
  readonly pineB = tree("pine", true, 1);
  readonly pineBFar = tree("pine", false, 1);
  readonly spruceB = tree("spruce", true, 1);
  readonly spruceBFar = tree("spruce", false, 1);
  readonly oakB = tree("oak", true, 1);
  readonly oakBFar = tree("oak", false, 1);
  readonly oliveB = tree("olive", true, 1);
  readonly oliveBFar = tree("olive", false, 1);
  readonly scotsB = tree("scots", true, 1);
  readonly scotsBFar = tree("scots", false, 1);
  readonly bush = tree("bush", true);
  readonly bushFar = tree("bush", false);
  readonly tuft = tuft(false);
  readonly flower = tuft(true);
  readonly meadow: THREE.BufferGeometry;
  readonly rock = painted([[new THREE.DodecahedronGeometry(1.1, 0).scale(1.4, 0.8, 1.1).translate(0, 0.5, 0), 0x8d8f8c]]);
  readonly bale = painted([[new THREE.CylinderGeometry(0.75, 0.75, 1.2, 12).rotateZ(Math.PI / 2).translate(0, 0.75, 0), 0xd9b45a]]);
  readonly house = painted([
    [new THREE.BoxGeometry(7, 4, 5.5).translate(0, 2, 0), 0xf0e6d2],
    [new THREE.ConeGeometry(5.2, 2.8, 4).rotateY(Math.PI / 4).scale(1, 1, 0.82).translate(0, 5.4, 0), 0xb4472f],
    [new THREE.BoxGeometry(1.1, 2.1, 0.1).translate(-1.4, 1.05, 2.76), 0x6d4a31],
    [new THREE.BoxGeometry(1.2, 1, 0.1).translate(1.5, 2.2, 2.76), 0x6f9cc4],
  ]);
  readonly metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide });
  readonly delineator = painted([
    [new THREE.BoxGeometry(0.12, 1.05, 0.1).translate(0, 0.525, 0), 0xf2f2ee],
    [new THREE.BoxGeometry(0.126, 0.26, 0.106).translate(0, 0.8, 0), 0x1d1f22],
    [new THREE.BoxGeometry(0.05, 0.12, 0.11).translate(0, 0.82, 0), 0xe8a23a],
  ]);
  readonly lamp = painted([
    [new THREE.CylinderGeometry(0.06, 0.09, 7.4, 8).translate(0, 3.7, 0), 0x3d4844],
    [new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6).rotateZ(Math.PI / 2).translate(0.72, 7.3, 0), 0x3d4844],
    [new THREE.BoxGeometry(0.5, 0.14, 0.26).translate(1.45, 7.25, 0), 0x2f3734],
    [new THREE.BoxGeometry(0.42, 0.02, 0.2).translate(1.45, 7.17, 0), 0xe9e4d2],
  ]);
  readonly post = painted([
    [new THREE.BoxGeometry(0.12, 0.9, 0.12).translate(0, 0.45, 0), 0xf4f4f0],
    [new THREE.BoxGeometry(0.13, 0.18, 0.13).translate(0, 0.72, 0), 0x23262b],
  ]);

  constructor(readonly fine = true) {
    this.meadow = meadowClump(fine ? 0.78 : 1);
    for (const part of Object.values(this)) if (part instanceof THREE.Material && part.alphaToCoverage) part.transparent = !fine;
    this.ground = surface("ground", this.smooth, this.grass, { side: THREE.DoubleSide }, fine);
    this.road = surface("road", this.smooth, this.asphalt, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }, fine);
  }

  dispose() {
    Object.values(this).forEach((resource: { dispose?: () => void }) => resource.dispose?.());
  }
}

class Strip {
  private positions: number[] = [];
  private colours: number[] = [];
  private uvs: number[] = [];
  private soils: number[] = [];
  private indices: number[] = [];

  quad(corners: THREE.Vector3[], colour: THREE.Color, soil: Soil = DRY, across?: [number, number]) {
    const base = this.positions.length / 3;
    corners.forEach((corner, i) => {
      this.positions.push(corner.x, corner.y, corner.z);
      this.colours.push(colour.r, colour.g, colour.b);
      this.soils.push(...soil);
      if (across) this.uvs.push(across[i % 2], 0);
      else this.uvs.push(corner.x / TEXTURE_METRES, corner.z / TEXTURE_METRES);
    });
    this.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("soil", new THREE.Float32BufferAttribute(this.soils, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    return geometry;
  }
}

const GROUND = { village: 0x6fa24a, meadow: 0x79ad45, forest: 0x47703a, field: 0x8aa845, coast: 0x85a64e, alpine: 0x7d8a63 };
const SAND = 0xdcc892;
const SEA = 0x2f79a8;
const ROCK = 0x8b8780;
const SNOW = 0xeef2f5;
const CROPS = [0xd8b955, 0x93b04a, 0xa8804f, 0xc9c25a, 0x6f9e45];

type Soil = [number, number, number, number];
const DRY: Soil = [0, 0, 0, 1];
const SOILS: Record<number, Soil> = { [SAND]: [0, 1, 0, 1], [SEA]: [0, 0, 0, 0], [ROCK]: [0, 0.2, 0.9, 1], [SNOW]: [0, 0, 0.6, 1] };

export function groundColour(path: RoadPath, distance: number, lateral: number): [THREE.Color, Soil] {
  const away = Math.abs(lateral);
  if (away <= 3.8) return [new THREE.Color(0x9a927f), [0, 0.8, 0, 1]];
  const kind = path.biome(distance);
  let hex = GROUND[kind];
  let soil = SOILS[hex] ?? DRY;
  if (kind === "coast" && lateral < -8) {
    const underWater = path.ground(distance, lateral).y <= path.lowest - SEA_DEPTH + 2.5;
    hex = underWater ? SEA : SAND;
    soil = SOILS[hex];
  }
  if (kind === "alpine" && away > 28) {
    hex = Math.sin(distance * 0.021 + lateral * 0.05) > 0.45 || away > 150 ? SNOW : ROCK;
    soil = SOILS[hex];
  }
  if (kind === "field" && away > 8) {
    const patch = Math.floor(distance / 80) * 7 + Math.floor(away / 45) * 3 + (lateral > 0 ? 1 : 0);
    hex = CROPS[Math.abs(patch) % CROPS.length];
    soil = [0, 0.45, 0, 1];
  }
  const shade = 0.93 + 0.1 * Math.abs(Math.sin(distance * 0.043 + lateral * 0.19));
  return [new THREE.Color(hex).multiplyScalar(shade), soil];
}

function terrain(path: RoadPath, from: number, to: number): THREE.BufferGeometry {
  const strip = new Strip();
  const steps = Math.max(Math.round((to - from) / 10), 1);
  const length = (to - from) / steps;
  for (let i = 0; i < steps; i++) {
    const a = from + i * length;
    const b = a + length;
    for (let j = 0; j < LATERAL.length - 1; j++) {
      const [left, right] = [LATERAL[j], LATERAL[j + 1]];
      const [colour, soil] = groundColour(path, a, Math.abs(left) < Math.abs(right) ? right : left);
      strip.quad([path.ground(a, left), path.ground(a, right), path.ground(b, left), path.ground(b, right)], colour, soil);
    }
  }
  return strip.build();
}

function tarmac(path: RoadPath, from: number, to: number): THREE.BufferGeometry {
  const strip = new Strip();
  const steps = Math.max(Math.round((to - from) / 4), 1);
  const length = (to - from) / steps;
  const at = (distance: number, lateral: number, lift: number) => {
    const point = path.offset(distance, lateral);
    point.y += lift;
    return point;
  };
  const band = (a: number, b: number, left: number, right: number, lift: number, colour: THREE.Color) =>
    strip.quad([at(a, left, lift), at(a, right, lift), at(b, left, lift), at(b, right, lift)], colour, DRY, [left, right]);
  const white = new THREE.Color(0xe9e9e4);
  for (let i = 0; i < steps; i++) {
    const a = from + i * length;
    const grain = 0.94 + 0.1 * Math.abs(Math.sin(a * 1.7));
    band(a, a + length, -HALF_ROAD, HALF_ROAD, 0.02, new THREE.Color(0x56585c).multiplyScalar(grain));
    for (const edge of [-HALF_ROAD + 0.25, HALF_ROAD - 0.37]) band(a, a + length, edge, edge + 0.12, 0.035, white);
  }
  for (let a = Math.ceil(from / 9) * 9; a < to; a += 9) band(a, a + 3, -0.07, 0.07, 0.035, white);
  return strip.build();
}

interface Placement {
  geometry: THREE.BufferGeometry;
  count: number;
  from: number;
  to: number;
  size: [number, number];
  face?: boolean;
  far?: THREE.BufferGeometry;
  landOnly?: boolean;
}

function plant(path: RoadPath, kit: SceneryKit, start: number, density: number, shadows: boolean): THREE.InstancedMesh[] {
  const end = Math.min(start + CHUNK_METRES, path.length);
  const random = seeded(path.route.seed * 7919 + Math.round(start));
  const kind = path.biome(start + CHUNK_METRES / 2);
  const share = (end - start) / CHUNK_METRES;
  const plans: Record<typeof kind, Placement[]> = {
    forest: [
      { geometry: kit.pine, far: kit.pineFar, count: 170, from: 7, to: 110, size: [0.8, 1.5] },
      { geometry: kit.oak, far: kit.oakFar, count: 45, from: 7, to: 90, size: [0.7, 1.2] },
      { geometry: kit.bush, count: 60, from: 4.5, to: 20, size: [0.6, 1.4] },
    ],
    meadow: [
      { geometry: kit.oak, far: kit.oakFar, count: 14, from: 9, to: 150, size: [0.8, 1.4] },
      { geometry: kit.bush, count: 50, from: 5, to: 90, size: [0.5, 1.3] },
    ],
    field: [
      { geometry: kit.oak, far: kit.oakFar, count: 6, from: 10, to: 160, size: [0.9, 1.3] },
      { geometry: kit.bale, count: 14, from: 9, to: 60, size: [0.8, 1.1] },
      { geometry: kit.bush, count: 18, from: 4.5, to: 8, size: [0.4, 0.8] },
    ],
    village: [
      { geometry: kit.house, count: 14, from: 11, to: 45, size: [0.8, 1.15], face: true },
      { geometry: kit.oak, far: kit.oakFar, count: 18, from: 8, to: 80, size: [0.6, 1] },
    ],
    coast: [
      { geometry: kit.bush, count: 40, from: 5, to: 70, size: [0.5, 1.4], landOnly: true },
      { geometry: kit.oak, far: kit.oakFar, count: 12, from: 10, to: 130, size: [0.6, 1.1], landOnly: true },
      { geometry: kit.rock, count: 16, from: 9, to: 26, size: [0.4, 1.3] },
    ],
    alpine: [
      { geometry: kit.rock, count: 70, from: 5, to: 90, size: [0.5, 2.6] },
      { geometry: kit.pine, far: kit.pineFar, count: 14, from: 8, to: 70, size: [0.4, 0.9] },
    ],
  };
  const posts: Placement = { geometry: kit.post, count: 20, from: 3.9, to: 3.9, size: [1, 1] };
  const dummy = new THREE.Object3D();
  return [posts, ...plans[kind]].flatMap((plan, index) => {
    const regular = index === 0;
    const count = Math.max(Math.round(plan.count * share * (regular ? 1 : density)), 1);
    const near: [THREE.Matrix4, number][] = [];
    const far: [THREE.Matrix4, number][] = [];
    for (let i = 0; i < count; i++) {
      const distance = regular ? start + Math.floor(i / 2) * 25 : start + random() * (end - start);
      const side = regular ? (i % 2 ? 1 : -1) : plan.landOnly || random() >= 0.5 ? 1 : -1;
      const lateral = side * (plan.from + (plan.to - plan.from) * random() ** 1.4);
      path.ground(distance, lateral, dummy.position);
      const size = plan.size[0] + (plan.size[1] - plan.size[0]) * random();
      dummy.scale.setScalar(size);
      if (plan.face) {
        const road = path.point(distance);
        dummy.rotation.set(0, Math.atan2(road.x - dummy.position.x, road.z - dummy.position.z), 0);
      } else dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      const tint = regular ? 1 : 0.85 + random() * 0.3;
      (plan.far && Math.abs(lateral) > FAR_METRES ? far : near).push([dummy.matrix.clone(), tint]);
    }
    return [
      { geometry: plan.geometry, placed: near, shadow: shadows && !regular },
      { geometry: plan.far ?? plan.geometry, placed: far, shadow: false },
    ]
      .filter(({ placed }) => placed.length)
      .map(({ geometry, placed, shadow }) => {
        const mesh = new THREE.InstancedMesh(geometry, [kit.house, kit.post, kit.bale, kit.rock].includes(geometry) ? kit.solid : kit.foliage, placed.length);
        placed.forEach(([matrix, tint], i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, geometry === kit.house || geometry === kit.post || geometry === kit.bale || geometry === kit.rock ? new THREE.Color(tint, tint, tint) : leafTint(tint, patchiness(matrix.elements[12], matrix.elements[14]) * 0.6 + Math.sin(i * 12.9898) * 0.4));
        });
        mesh.castShadow = shadow;
        mesh.computeBoundingSphere();
        return mesh;
      });
  });
}

export class ChunkStreamer {
  private loaded = new Map<number, THREE.Group>();
  readonly total: number;

  constructor(
    private scene: THREE.Scene,
    private path: RoadPath,
    private kit: SceneryKit,
    private options: { ahead: number; density: number; shadows: boolean },
  ) {
    this.total = Math.ceil(path.length / CHUNK_METRES);
  }

  update(distance: number, limit = 2) {
    const current = Math.floor(distance / CHUNK_METRES);
    const wanted = new Set<number>();
    const reach = Math.ceil(this.options.ahead / CHUNK_METRES);
    for (let step = -1; step <= reach; step++) {
      const index = current + step;
      if (!this.path.oneWay) wanted.add(((index % this.total) + this.total) % this.total);
      else if (index >= 0 && index < this.total) wanted.add(index);
    }
    for (const [index, group] of this.loaded) if (!wanted.has(index)) this.unload(index, group);
    let built = 0;
    for (const index of wanted) {
      if (this.loaded.has(index) || built >= limit) continue;
      this.load(index);
      built++;
    }
  }

  reduce() {
    this.options = { ahead: this.options.ahead * 0.7, density: this.options.density * 0.5, shadows: false };
    this.dispose();
  }

  get size() {
    return this.loaded.size;
  }

  private load(index: number) {
    const from = index * CHUNK_METRES;
    const to = Math.min(from + CHUNK_METRES, this.path.length);
    const group = new THREE.Group();
    const land = new THREE.Mesh(terrain(this.path, from, to), this.kit.ground);
    const road = new THREE.Mesh(tarmac(this.path, from, to), this.kit.road);
    land.receiveShadow = road.receiveShadow = true;
    group.add(land, road, ...plant(this.path, this.kit, from, this.options.density, this.options.shadows));
    this.scene.add(group);
    this.loaded.set(index, group);
  }

  private unload(index: number, group: THREE.Group) {
    this.scene.remove(group);
    for (const child of group.children) {
      if (child instanceof THREE.InstancedMesh) child.dispose();
      else if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    this.loaded.delete(index);
  }

  dispose() {
    for (const [index, group] of this.loaded) this.unload(index, group);
  }
}
