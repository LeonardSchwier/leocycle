import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Landmark, Scenery, TerrainTile } from "../api/types";
import { seeded } from "./path";
import type { SceneryKit } from "./scenery";

export const CELL_METRES = 320;
const GROUND = [0x76a648, 0x3f6b38, 0xb9a75a, 0xa7a49a, 0x9d968a, 0xdcc892, 0x2f79a8, 0x7c8a50];
const DRY_GROUND = [0x9aa35a, 0x52693a, 0xc2a566, 0xb7ad9c, 0xb4a998, 0xdcc892, 0x2f79a8, 0x8d8e5c];
const TEXTURE_METRES = 7;
const ROCK = 0xb6ad9f;
const WATER = 6;
const HALF_ROAD = 3.2;

export function terrainGeometry(tile: TerrainTile, dry: boolean): THREE.BufferGeometry {
  const { n, step, h, k } = tile;
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  const colours = new Float32Array(positions.length);
  const uvs = new Float32Array((n + 1) * (n + 1) * 2);
  const palette = dry ? DRY_GROUND : GROUND;
  const colour = new THREE.Color();
  const rock = new THREE.Color(ROCK);
  const slope = (row: number, col: number) => {
    const at = (r: number, c: number) => h[Math.min(Math.max(r, 0), n) * (n + 1) + Math.min(Math.max(c, 0), n)] / 10;
    return Math.hypot(at(row, col + 1) - at(row, col - 1), at(row + 1, col) - at(row - 1, col)) / (2 * step);
  };
  for (let i = 0; i < h.length; i++) {
    const x = tile.x + (i % (n + 1)) * step;
    const z = tile.z + Math.floor(i / (n + 1)) * step;
    positions.set([x, h[i] / 10, z], i * 3);
    const shade = 0.9 + 0.16 * Math.abs(Math.sin(x * 0.037) * Math.cos(z * 0.029));
    colour.setHex(palette[k[i]]);
    if (k[i] !== WATER) colour.lerp(rock, Math.min(Math.max((slope(Math.floor(i / (n + 1)), i % (n + 1)) - 0.45) * 2.2, 0), 0.92));
    colour.multiplyScalar(shade).toArray(colours, i * 3);
    uvs.set([x / TEXTURE_METRES, z / TEXTURE_METRES], i * 2);
  }
  const skip = new Set(tile.skip ?? []);
  const indices: number[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (skip.has(row * n + col)) continue;
      const a = row * (n + 1) + col;
      const below = a + n + 1;
      indices.push(a, below, a + 1, a + 1, below, below + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

class Surface {
  private positions: number[] = [];
  private colours: number[] = [];
  private uvs: number[] = [];

  triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, colour: THREE.Color) {
    for (const corner of [a, b, c]) {
      this.positions.push(corner.x, corner.y, corner.z);
      this.colours.push(colour.r, colour.g, colour.b);
      this.uvs.push(corner.x / TEXTURE_METRES, corner.z / TEXTURE_METRES);
    }
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: THREE.Color) {
    this.triangle(a, b, c, colour);
    this.triangle(b, d, c, colour);
  }

  get empty() {
    return this.positions.length === 0;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
  }
}

function ribbon(surface: Surface, points: THREE.Vector3[], left: number, right: number, lift: number, colour: THREE.Color, dash = 0) {
  const side = (i: number, offset: number) => {
    const a = points[Math.max(i - 1, 0)];
    const b = points[Math.min(i + 1, points.length - 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return new THREE.Vector3(points[i].x - ((b.z - a.z) / length) * offset, points[i].y + lift, points[i].z + ((b.x - a.x) / length) * offset);
  };
  for (let i = 0; i + 1 < points.length; i++) {
    if (dash && i % dash) continue;
    surface.quad(side(i, left), side(i, right), side(i + 1, left), side(i + 1, right), colour);
  }
}

function triples(values: number[], offsetY = 0): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < values.length; i += 3) out.push(new THREE.Vector3(values[i], values[i + 2] + offsetY, values[i + 1]));
  return out;
}

const WALLS = { dry: [0xf0e3c8, 0xe6c99a, 0xd9b38c, 0xf4ede0], urban: [0xece4d4, 0xd8c3a5, 0xc9b8a8, 0xf2efe8, 0xb9a99a] };
const ROOFS = { dry: [0xb8663f, 0xc2774a, 0xa95a38], urban: [0x9a4a35, 0x6d6f74, 0xa65a3c, 0x55585e] };

function building(surface: Surface, ring: number[], height: number, base: number, dry: boolean, random: () => number) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i], ring[i + 1]));
  const palette = dry ? "dry" : "urban";
  const wall = new THREE.Color(WALLS[palette][Math.floor(random() * WALLS[palette].length)]);
  const roof = new THREE.Color(ROOFS[palette][Math.floor(random() * ROOFS[palette].length)]);
  const glass = wall.clone().multiplyScalar(0.45);
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  if (THREE.ShapeUtils.isClockWise(points)) points.reverse();
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    surface.quad(at(p, base - 1), at(p, base + height), at(q, base - 1), at(q, base + height), wall);
    const outward = new THREE.Vector2(q.y - p.y, p.x - q.x).normalize().multiplyScalar(0.06);
    const length = p.distanceTo(q);
    const windows = Math.floor(length / 2.8);
    for (let floor = 1; floor + 1.3 < height; floor += 3) {
      for (let w = 0; w < windows; w++) {
        const from = p.clone().lerp(q, (w + 0.5) / windows - 0.45 / length).add(outward);
        const to = p.clone().lerp(q, (w + 0.5) / windows + 0.45 / length).add(outward);
        surface.quad(at(from, base + floor), at(from, base + floor + 1.3), at(to, base + floor), at(to, base + floor + 1.3), glass);
      }
    }
  });
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(points, [])) surface.triangle(at(points[a], base + height), at(points[c], base + height), at(points[b], base + height), roof);
}

function painted(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute("uv");
  const colour = new THREE.Color(hex);
  const count = flat.getAttribute("position").count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(values, i * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(values, 3));
  return flat;
}

export function landmarkGeometry(kind: Landmark["kind"]): THREE.BufferGeometry {
  const stone = 0xd9cdb2;
  const gold = 0xd9ac3c;
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) =>
    parts.push(painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex));
  const round = (top: number, bottom: number, h: number, x: number, y: number, hex: number, z = 0) =>
    parts.push(painted(new THREE.CylinderGeometry(top, bottom, h, 16).translate(x, y, z), hex));
  if (kind === "gate") {
    for (const z of [-30, -18, -11, -4, 4, 11, 18, 30]) for (const x of [-4, 4]) round(0.9, 1.05, 14, x, 7, stone, z);
    box(11, 3.5, 64, 0, 15.75, 0, stone);
    box(9, 2.5, 22, 0, 18.75, 0, stone);
    box(3, 1.6, 7, 0, 20.8, 0, 0x4f7a6a);
    box(1, 2.6, 1, 0, 22.6, 0, 0x4f7a6a);
  } else if (kind === "column") {
    box(18, 4, 18, 0, 2, 0, 0xb06a54);
    round(7, 7, 5, 0, 6.5, stone);
    round(2.6, 3.4, 46, 0, 32, stone);
    for (const y of [20, 33, 46]) round(3.4, 3.4, 1.2, 0, y, gold);
    round(0.4, 2.2, 7, 0, 58.5, gold);
    box(6, 1, 1, 0, 62, 0, gold);
  } else {
    round(5, 8, 200, 0, 100, 0xc9ccd1);
    parts.push(painted(new THREE.SphereGeometry(16, 24, 16).translate(0, 212, 0), 0xaab4c2));
    round(2.5, 3.5, 50, 0, 250, 0xc9ccd1);
    for (let i = 0; i < 5; i++) round(1.2, 1.2, 20, 0, 285 + i * 20, i % 2 ? 0xf4f4f0 : 0xc8453a);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

interface Cell {
  group: THREE.Group;
  centre: THREE.Vector2;
  half: number;
  trees: THREE.InstancedMesh[];
}

export class RealScenery {
  private cells: Cell[] = [];
  private owned: THREE.BufferGeometry[] = [];
  private reach: number;
  private visible = 0;
  private road: THREE.MeshLambertMaterial;
  private built = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  constructor(
    private scene: THREE.Scene,
    data: Scenery,
    private kit: SceneryKit,
    private options: { ahead: number; density: number; shadows: boolean },
  ) {
    this.reach = options.ahead * 1.8;
    this.road = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, map: kit.asphalt });
    this.terrain(data);
    this.furnish(data);
    for (const mark of data.landmarks) {
      const mesh = new THREE.Mesh(this.keep(landmarkGeometry(mark.kind)), this.kit.solid);
      mesh.position.set(mark.x, mark.y, mark.z);
      mesh.castShadow = options.shadows;
      this.scene.add(mesh);
    }
  }

  private keep(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
    this.owned.push(geometry);
    return geometry;
  }

  private cell(x: number, z: number, size: number): Cell {
    const group = new THREE.Group();
    this.scene.add(group);
    const cell = { group, centre: new THREE.Vector2(x, z), half: size / 2, trees: [] };
    this.cells.push(cell);
    return cell;
  }

  private terrain(data: Scenery) {
    for (const tile of data.terrain.tiles) {
      const size = tile.n * tile.step;
      const mesh = new THREE.Mesh(this.keep(terrainGeometry(tile, data.dry)), this.kit.ground);
      mesh.receiveShadow = true;
      this.cell(tile.x + size / 2, tile.z + size / 2, size).group.add(mesh);
    }
  }

  private furnish(data: Scenery) {
    const cells = new Map<string, { built: Surface; roads: Surface; trees: [number, number, number, number][] }>();
    const bucket = (x: number, z: number) => {
      const key = `${Math.floor(x / CELL_METRES)},${Math.floor(z / CELL_METRES)}`;
      let found = cells.get(key);
      if (!found) cells.set(key, (found = { built: new Surface(), roads: new Surface(), trees: [] }));
      return found;
    };
    const random = seeded(7);
    for (const item of data.buildings) building(bucket(item.p[0], item.p[1]).built, item.p, item.h, item.y, data.dry, random);
    const stone = new THREE.Color(0xb9ad98);
    for (const wall of data.walls) {
      const corners = triples(wall.p);
      for (let i = 0; i + 1 < corners.length; i++) {
        const [a, b] = [corners[i], corners[i + 1]];
        const up = new THREE.Vector3(0, 0.9, 0);
        bucket(a.x, a.z).built.quad(a, a.clone().add(up), b, b.clone().add(up), stone);
      }
    }
    const asphalt = new THREE.Color(0x585b60);
    for (const side of data.roads) {
      const points = triples(side.p);
      ribbon(bucket(points[0].x, points[0].z).roads, points, -side.w / 2, side.w / 2, 0.25, asphalt);
    }
    this.ridden(triples(data.road), (point) => bucket(point.x, point.z).roads);
    for (const tree of data.trees) bucket(tree[0], tree[1]).trees.push(tree);

    for (const [key, content] of cells) {
      const [i, j] = key.split(",").map(Number);
      const cell = this.cell((i + 0.5) * CELL_METRES, (j + 0.5) * CELL_METRES, CELL_METRES);
      if (!content.built.empty) {
        const mesh = new THREE.Mesh(this.keep(content.built.build()), this.built);
        mesh.castShadow = this.options.shadows;
        cell.group.add(mesh);
      }
      if (!content.roads.empty) {
        const mesh = new THREE.Mesh(this.keep(content.roads.build()), this.road);
        mesh.receiveShadow = true;
        cell.group.add(mesh);
      }
      this.plant(cell, content.trees, data.dry);
    }
  }

  private ridden(points: THREE.Vector3[], target: (point: THREE.Vector3) => Surface) {
    const asphalt = new THREE.Color(0x4a4d52);
    const white = new THREE.Color(0xe9e9e4);
    for (let start = 0; start + 1 < points.length; start += 32) {
      const part = points.slice(start, start + 33);
      const surface = target(part[0]);
      ribbon(surface, part, -HALF_ROAD, HALF_ROAD, 0.05, asphalt);
      for (const edge of [-HALF_ROAD + 0.25, HALF_ROAD - 0.37]) ribbon(surface, part, edge, edge + 0.12, 0.08, white);
      ribbon(surface, part, -0.07, 0.07, 0.08, white, 2);
    }
  }

  private plant(cell: Cell, trees: [number, number, number, number][], dry: boolean) {
    const random = seeded(Math.round(cell.centre.x * 31 + cell.centre.y));
    const kinds = new Map<THREE.BufferGeometry, THREE.Matrix4[]>();
    const dummy = new THREE.Object3D();
    for (const [x, z, kind, y] of trees) {
      if (random() > this.options.density) continue;
      const geometry = kind === 3 ? this.kit.rock : kind === 2 ? this.kit.bush : kind === 1 || (!dry && random() < 0.6) ? this.kit.oakFar : this.kit.pine;
      dummy.position.set(x, y - 0.2, z);
      dummy.scale.setScalar((kind >= 2 ? 1.2 : dry ? 0.8 : 1.1) * (0.6 + random() * 0.8));
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      const list = kinds.get(geometry) ?? [];
      list.push(dummy.matrix.clone());
      kinds.set(geometry, list);
    }
    for (const [geometry, matrices] of kinds) {
      const mesh = new THREE.InstancedMesh(geometry, this.kit.solid, matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.castShadow = this.options.shadows;
      mesh.computeBoundingSphere();
      cell.trees.push(mesh);
      cell.group.add(mesh);
    }
  }

  update(position: THREE.Vector3) {
    this.visible = 0;
    for (const cell of this.cells) {
      const dx = Math.max(Math.abs(cell.centre.x - position.x) - cell.half, 0);
      const dz = Math.max(Math.abs(cell.centre.y - position.z) - cell.half, 0);
      const away = Math.hypot(dx, dz);
      cell.group.visible = away < this.reach;
      if (cell.group.visible) this.visible++;
      cell.trees.forEach((mesh) => (mesh.visible = away < this.reach * 0.6));
    }
  }

  reduce() {
    this.reach *= 0.6;
  }

  get size() {
    return this.visible;
  }

  dispose() {
    for (const cell of this.cells) {
      cell.trees.forEach((mesh) => mesh.dispose());
      this.scene.remove(cell.group);
    }
    this.cells = [];
    this.owned.forEach((geometry) => geometry.dispose());
    this.road.dispose();
    this.built.dispose();
  }
}
