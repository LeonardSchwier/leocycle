import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Landmark, Scenery, TerrainTile } from "../api/types";
import { leafTint, patchiness } from "./foliage";
import { seeded } from "./path";
import type { SceneryKit } from "./scenery";
import { SUN } from "./sky";
import { surface } from "./materials";
import { themeFor, type Theme, type TreeKind } from "./themes";

export const CELL_METRES = 320;
const WATER = 6;
const TEXTURE_METRES = 7;
const HALF_ROAD = 3.2;
const NEAR_METRES = 110;
const DETAIL_METRES = 45;
const BLOCK_METRES = 80;
const CLEAR_METRES = HALF_ROAD + 1.2;
const TOWN_METRES = 30;
const DROP_METRES = 2.2;
const PART_POINTS = 32;
const SHOULDER_METRES = 0.45;
const SHADE_AWAY = new THREE.Vector3(SUN.x, 0, SUN.z).normalize();
const POST_POINTS = 8;
const LAMP_POINTS = 8;

const LOW_MEADOW_REACH = 13;
const LOW_MEADOW_PER_METRE = 22;
const LOW_DETAIL_METRES = 22;
const SHADE_LIFT = 0.1;

type TreeShape = TreeKind | "bush" | "rock";
const CROWN: Record<TreeShape, number> = { pine: 2.7, spruce: 2.4, leafy: 2.7, olive: 2, scots: 2, cypress: 1.1, bush: 1.1, rock: 0 };
const VARIANTS = new Set<TreeShape>(["pine", "spruce", "leafy", "olive", "scots"]);
type Facade = [number, number, number, number];

const PLAIN: Facade = [0, 0, 0, 0];
const PLASTER: Facade = [1, 0, 0, 0];
const BRICK: Facade = [0, 1, 0, 0];
const TILES: Facade = [0, 0, 1, 0];
const GLASS: Facade = [0, 0, 0, 1];
const STONE: Facade = [0, 1, 1, 0];

export const SOIL: [number, number, number, number][] = [
  [0, 0, 0, 1],
  [0, 0.15, 0, 1],
  [0, 0.45, 0, 1],
  [0, 0.6, 0, 1],
  [0, 0.3, 0.8, 1],
  [0, 1, 0, 1],
  [0, 0, 0, 0],
  [0, 0.3, 0, 1],
];

export function terrainGeometry(tile: TerrainTile, theme: Theme): THREE.BufferGeometry {
  const { n, step, h, k } = tile;
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  const colours = new Float32Array(positions.length);
  const uvs = new Float32Array((n + 1) * (n + 1) * 2);
  const soil = new Float32Array((n + 1) * (n + 1) * 4);
  const colour = new THREE.Color();
  const rock = new THREE.Color(theme.rock);
  const slope = (row: number, col: number) => {
    const at = (r: number, c: number) => h[Math.min(Math.max(r, 0), n) * (n + 1) + Math.min(Math.max(c, 0), n)] / 10;
    return Math.hypot(at(row, col + 1) - at(row, col - 1), at(row + 1, col) - at(row - 1, col)) / (2 * step);
  };
  for (let i = 0; i < h.length; i++) {
    const x = tile.x + (i % (n + 1)) * step;
    const z = tile.z + Math.floor(i / (n + 1)) * step;
    positions.set([x, h[i] / 10, z], i * 3);
    const shade = 0.9 + 0.16 * Math.abs(Math.sin(x * 0.037) * Math.cos(z * 0.029));
    colour.setHex(theme.ground[k[i]]);
    if (k[i] !== WATER) colour.lerp(rock, Math.min(Math.max((slope(Math.floor(i / (n + 1)), i % (n + 1)) - 0.45) * 2.2, 0), 0.92));
    colour.multiplyScalar(shade).toArray(colours, i * 3);
    uvs.set([x / TEXTURE_METRES, z / TEXTURE_METRES], i * 2);
    soil.set(SOIL[k[i]] ?? SOIL[0], i * 4);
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
  geometry.setAttribute("soil", new THREE.BufferAttribute(soil, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

class Surface {
  private positions: number[] = [];
  private colours: number[] = [];
  private uvs: number[] = [];
  private facades: number[] = [];
  private weathering: [number, number] | null = null;

  constructor(private readonly walls = false) {}

  weather(ground: number, top: number) {
    this.weathering = [ground, top];
  }

  dry() {
    this.weathering = null;
  }

  triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, colour: THREE.Color, across?: [number, number, number], facade = PLAIN, tints?: [THREE.Color, THREE.Color, THREE.Color]) {
    [a, b, c].forEach((corner, i) => {
      const tint = tints ? tints[i] : colour;
      this.positions.push(corner.x, corner.y, corner.z);
      this.colours.push(tint.r, tint.g, tint.b);
      this.facades.push(...facade);
      if (across) this.uvs.push(across[i], 0);
      else if (this.weathering) this.uvs.push(corner.y - this.weathering[0], this.weathering[1] - corner.y);
      else if (this.walls) this.uvs.push(99, 99);
      else this.uvs.push(corner.x / TEXTURE_METRES, corner.z / TEXTURE_METRES);
    });
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: THREE.Color, across?: [number, number], facade = PLAIN, far?: THREE.Color) {
    this.triangle(a, b, c, colour, across && [across[0], across[1], across[0]], facade, far && [colour, far, colour]);
    this.triangle(b, d, c, colour, across && [across[1], across[1], across[0]], facade, far && [far, far, colour]);
  }

  get empty() {
    return this.positions.length === 0;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("soil", new THREE.Float32BufferAttribute(this.facades, 4));
    geometry.computeVertexNormals();
    return geometry;
  }
}

function townKey(x: number, z: number): number {
  return Math.floor(x / TOWN_METRES) * 65536 + Math.floor(z / TOWN_METRES);
}

function box(surface: Surface, centre: THREE.Vector3, across: THREE.Vector3, width: number, depth: number, bottom: number, top: number, colour: THREE.Color) {
  const along = new THREE.Vector3(across.z, 0, -across.x);
  const corner = (u: number, v: number, y: number) => centre.clone().addScaledVector(along, (u * width) / 2).addScaledVector(across, (v * depth) / 2).setY(y);
  const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  for (let k = 0; k < 4; k++) {
    const [[u1, v1], [u2, v2]] = [ring[k], ring[k + 1]];
    surface.quad(corner(u1, v1, top), corner(u1, v1, bottom), corner(u2, v2, top), corner(u2, v2, bottom), colour);
  }
  surface.quad(corner(-1, -1, top), corner(1, -1, top), corner(-1, 1, top), corner(1, 1, top), colour);
}

function stones(surface: Surface, from: THREE.Vector3, to: THREE.Vector3, across: THREE.Vector3, thickness: number, height: number, colour: THREE.Color, random: () => number) {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const count = Math.max(Math.round(length / 0.9), 1);
  for (let k = 0; k < count; k++) {
    const [a, b] = [from.clone().lerp(to, k / count), from.clone().lerp(to, (k + 1) / count)];
    const top = height + (random() - 0.5) * 0.06;
    const shade = colour.clone().multiplyScalar(0.88 + random() * 0.18);
    const corner = (point: THREE.Vector3, side: number, y: number) => point.clone().addScaledVector(across, (side * thickness) / 2).setY(point.y + y);
    surface.quad(corner(a, -1, top), corner(a, -1, -0.4), corner(b, -1, top), corner(b, -1, -0.4), shade, undefined, STONE);
    surface.quad(corner(b, 1, top), corner(b, 1, -0.4), corner(a, 1, top), corner(a, 1, -0.4), shade, undefined, STONE);
    surface.quad(corner(a, 1, top), corner(a, -1, top), corner(b, 1, top), corner(b, -1, top), shade.clone().multiplyScalar(1.08), undefined, STONE);
    surface.quad(corner(a, -1, top), corner(a, -1, -0.4), corner(a, 1, top), corner(a, 1, -0.4), shade.clone().multiplyScalar(0.9), undefined, STONE);
  }
}

function ribbon(surface: Surface, points: THREE.Vector3[], left: number, right: number, lift: number, colour: THREE.Color, dash = 0, trim = 0, far?: THREE.Color) {
  const side = (i: number, offset: number) => {
    const a = points[Math.max(i - 1, 0)];
    const b = points[Math.min(i + 1, points.length - 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return new THREE.Vector3(points[i].x - ((b.z - a.z) / length) * offset, points[i].y + lift, points[i].z + ((b.x - a.x) / length) * offset);
  };
  for (let i = trim; i + 1 + trim < points.length; i++) {
    if (dash && i % dash) continue;
    surface.quad(side(i, left), side(i, right), side(i + 1, left), side(i + 1, right), colour, [left, right], PLAIN, far);
  }
}

export function level(road: number[], ridden: { x: number[]; y: number[]; z: number[] }, reach = 10): number[] {
  const size = 20;
  const index = new Map<number, number[]>();
  const count = ridden.x.length;
  const cell = (x: number, z: number) => Math.floor(x / size) * 65536 + Math.floor(z / size);
  for (let i = 0; i < count; i++) {
    const key = cell(ridden.x[i], ridden.z[i]);
    const list = index.get(key);
    if (list) list.push(i);
    else index.set(key, [i]);
  }
  const out = [...road];
  for (let r = 0; r < road.length; r += 3) {
    const [x, z] = [road[r], road[r + 1]];
    let best = reach;
    let height: number | null = null;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const i of index.get(cell(x, z) + a * 65536 + b) ?? []) {
          for (const j of [i - 1, i + 1]) {
            if (j < 0 || j >= count) continue;
            const [ax, az, bx, bz] = [ridden.x[i], ridden.z[i], ridden.x[j], ridden.z[j]];
            const span = (bx - ax) ** 2 + (bz - az) ** 2;
            const share = span ? Math.min(Math.max(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / span, 0), 1) : 0;
            const along = ridden.y[i] + (ridden.y[j] - ridden.y[i]) * share;
            const away = Math.hypot(ax + (bx - ax) * share - x, az + (bz - az) * share - z) + Math.abs(along - road[r + 2]);
            if (away < best) {
              best = away;
              height = along;
            }
          }
        }
      }
    }
    if (height !== null) out[r + 2] = height;
  }
  return out;
}

function triples(values: number[], offsetY = 0): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < values.length; i += 3) out.push(new THREE.Vector3(values[i], values[i + 2] + offsetY, values[i + 1]));
  return out;
}

function clearance(road: THREE.Vector3[]): (point: THREE.Vector3) => boolean {
  const blocks = new Map<string, THREE.Vector3[]>();
  const key = (i: number, j: number) => `${i},${j}`;
  for (const p of road) {
    const name = key(Math.floor(p.x / 16), Math.floor(p.z / 16));
    blocks.set(name, [...(blocks.get(name) ?? []), p]);
  }
  return (point) => {
    const [i, j] = [Math.floor(point.x / 16), Math.floor(point.z / 16)];
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (blocks.get(key(i + di, j + dj))?.some((p) => Math.hypot(p.x - point.x, p.z - point.z) < CLEAR_METRES)) return true;
      }
    }
    return false;
  };
}

function runs(points: THREE.Vector3[], keep: (point: THREE.Vector3) => boolean): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = [[]];
  for (const point of points) {
    if (keep(point)) out[out.length - 1].push(point);
    else out.push([]);
  }
  return out.filter((run) => run.length > 1);
}

const URBAN = 3;
const GRASSY: Record<number, number> = { 0: 1, 1: 0.3, 2: 0.25, 3: 0.35, 7: 0.6 };
const MEADOW_REACH = 28;
const CARPET_METRES = 14;
const CARPET_DENSITY = 3;

export class GroundHeight {
  private index = new Map<string, TerrainTile[]>();
  private skipped = new Map<TerrainTile, Set<number>>();

  constructor(tiles: TerrainTile[]) {
    for (const tile of tiles) {
      this.skipped.set(tile, new Set(tile.skip ?? []));
      const size = tile.n * tile.step;
      for (let i = Math.floor(tile.x / CELL_METRES); i * CELL_METRES < tile.x + size; i++) {
        for (let j = Math.floor(tile.z / CELL_METRES); j * CELL_METRES < tile.z + size; j++) {
          const key = `${i},${j}`;
          this.index.set(key, [...(this.index.get(key) ?? []), tile]);
        }
      }
    }
    for (const list of this.index.values()) list.sort((a, b) => a.step - b.step);
  }

  kind(x: number, z: number): number | null {
    for (const tile of this.index.get(`${Math.floor(x / CELL_METRES)},${Math.floor(z / CELL_METRES)}`) ?? []) {
      const [col, row] = [Math.round((x - tile.x) / tile.step), Math.round((z - tile.z) / tile.step)];
      if (col < 0 || row < 0 || col > tile.n || row > tile.n || this.skipped.get(tile)?.has(Math.min(row, tile.n - 1) * tile.n + Math.min(col, tile.n - 1))) continue;
      return tile.k[row * (tile.n + 1) + col];
    }
    return null;
  }

  at(x: number, z: number): number | null {
    for (const tile of this.index.get(`${Math.floor(x / CELL_METRES)},${Math.floor(z / CELL_METRES)}`) ?? []) {
      const fx = (x - tile.x) / tile.step;
      const fz = (z - tile.z) / tile.step;
      const [col, row] = [Math.floor(fx), Math.floor(fz)];
      if (col < 0 || row < 0 || col >= tile.n || row >= tile.n || this.skipped.get(tile)?.has(row * tile.n + col)) continue;
      const height = (r: number, c: number) => tile.h[r * (tile.n + 1) + c] / 10;
      const [u, v] = [fx - col, fz - row];
      if (u + v <= 1) return height(row, col) + u * (height(row, col + 1) - height(row, col)) + v * (height(row + 1, col) - height(row, col));
      const far = height(row + 1, col + 1);
      return far + (1 - u) * (height(row + 1, col) - far) + (1 - v) * (height(row, col + 1) - far);
    }
    return null;
  }
}

function footprints(data: Scenery): (point: THREE.Vector3) => boolean {
  return clearance(
    data.buildings.flatMap(({ p }) => {
      const corners = Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector3(p[i * 2], 0, p[i * 2 + 1]));
      return corners.flatMap((corner, i) => [0, 0.25, 0.5, 0.75].map((share) => corner.clone().lerp(corners[(i + 1) % corners.length], share)));
    }),
  );
}

function avenue(road: THREE.Vector3[], spacing: number, taken: ((point: THREE.Vector3) => boolean)[]): Scenery["trees"] {
  const out: Scenery["trees"] = [];
  const every = Math.max(Math.round(spacing / 5), 1);
  for (let i = every; i + 1 < road.length; i += every) {
    const [a, b] = [road[i - 1], road[i + 1]];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    for (const side of [-1, 1]) {
      const aside = side * (HALF_ROAD + 3);
      const point = new THREE.Vector3(road[i].x - ((b.z - a.z) / length) * aside, road[i].y, road[i].z + ((b.x - a.x) / length) * aside);
      if (!taken.some((near) => near(point))) out.push([point.x, point.z, 1, point.y]);
    }
  }
  return out;
}

function gardens(data: Scenery, built: (point: THREE.Vector3) => boolean, taken: ((point: THREE.Vector3) => boolean)[], amount: number): Scenery["trees"] {
  const out: Scenery["trees"] = [];
  const random = seeded(97);
  for (const { x, z, n, step, h, k } of data.terrain.tiles) {
    if (step > 20) continue;
    for (let i = 0; i < h.length; i++) {
      if (k[i] !== URBAN || random() > amount * 0.1) continue;
      const point = new THREE.Vector3(x + (i % (n + 1)) * step + (random() - 0.5) * step, h[i] / 10, z + Math.floor(i / (n + 1)) * step + (random() - 0.5) * step);
      if (built(point) || taken.some((near) => near(point))) continue;
      out.push([point.x, point.z, random() < 0.7 ? 1 : 2, point.y]);
    }
  }
  return out;
}

function building(surface: Surface, ring: number[], height: number, base: number, theme: Theme, random: () => number, fine = true, foot = 1) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < ring.length; i += 2) points.push(new THREE.Vector2(ring[i], ring[i + 1]));
  const pick = (colours: number[]) => new THREE.Color(colours[Math.floor(random() * colours.length)]);
  const wall = pick(theme.walls);
  const [red, green] = [(wall.getHex() >> 16) & 255, (wall.getHex() >> 8) & 255];
  const roof = pick(theme.roofs);
  const plinth = wall.clone().multiplyScalar(0.68);
  const course = wall.clone().multiplyScalar(0.9);
  const stone = new THREE.Color(0xd8d2c4);
  const glass = new THREE.Color(theme.window.colour);
  const curtain = new THREE.Color(0xd9cfbd);
  const frame = new THREE.Color(0xf3f0e8);
  const wood = new THREE.Color(theme.balcony ?? 0);
  const shutter = new THREE.Color(theme.shutter ?? 0);
  const door = new THREE.Color(0x5a4130);
  const masonry = red > green * 1.6 ? BRICK : PLASTER;
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  if (THREE.ShapeUtils.isClockWise(points)) points.reverse();
  const { width, height: tall, gap } = theme.window;
  const floors = Math.max(Math.round(height / 3), 1);
  const small = height < 14;
  const detail = seeded(Math.round(points[0].x * 31 + points[0].y * 17));
  const reveal = new THREE.Color(0x1d1f22);
  const metal = new THREE.Color(0x6d7175);
  const chalet = fine && small && theme.style === "chalet" && floors > 1;
  const timbered = fine && small && theme.style === "timbered" && masonry === PLASTER;
  const panels = fine && !small && theme.style === "panels";
  const timber = new THREE.Color(theme.balcony ?? 0x6b4426).multiplyScalar(1.25);
  const beam = new THREE.Color(0x3b2a1e);
  surface.weather(base, base + height);
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const outward = new THREE.Vector2(q.y - p.y, p.x - q.x).normalize();
    const length = p.distanceTo(q);
    const spot = (along: number, depth: number) => p.clone().lerp(q, along / length).addScaledVector(outward, depth);
    const face = (from: number, to: number, bottom: number, top: number, colour: THREE.Color, depth: number, facade = PLAIN) => {
      const [a, b] = [spot(from, depth), spot(to, depth)];
      surface.quad(at(a, base + bottom), at(a, base + top), at(b, base + bottom), at(b, base + top), colour, undefined, facade);
    };
    const ledge = (from: number, to: number, level: number, depth: number, colour: THREE.Color, front = true) => {
      if (front) face(from, to, level - 0.06, level, colour, depth);
      surface.quad(at(spot(from, depth), base + level), at(spot(from, 0), base + level), at(spot(to, depth), base + level), at(spot(to, 0), base + level), colour);
    };
    face(0, length, -foot, height, wall, 0, masonry);
    face(0, length, -foot, 0.55, plinth, 0.03, PLASTER);
    if (fine) ledge(0, length, 0.55, 0.05, plinth);
    face(0, length, height - 0.22, height, plinth, 0.05, masonry);
    if (fine) ledge(0, length, height - 0.22, 0.12, plinth);
    if (fine && masonry === PLASTER && floors > 1 && !timbered) for (let floor = 1; floor < floors && floor * 3 < height - 1; floor++) ledge(0, length, floor * 3 - 0.2, 0.04, course);
    if (chalet) {
      face(0, length, 2.85, height, timber, 0.015);
      for (let x = 0.25; x < length - 0.1; x += 0.5) face(x, x + 0.03, 2.85, height, timber.clone().multiplyScalar(0.55), 0.02);
      ledge(0, length, 2.85, 0.06, timber.clone().multiplyScalar(0.7));
    }
    if (timbered) {
      const slant = (from: number, to: number, bottom: number, top: number) => {
        const [a, b, c, d] = [spot(from, 0.02), spot(to, 0.02), spot(from + 0.16, 0.02), spot(to + 0.16, 0.02)];
        surface.quad(at(a, base + bottom), at(b, base + top), at(c, base + bottom), at(d, base + top), beam);
      };
      const bays = Math.max(Math.floor(length / gap), 1);
      for (let level = 0.55; level < height - 0.3; level += 3) {
        const top = Math.min(level + 3 - 0.55, height - 0.22);
        face(0, length, level, level + 0.16, beam, 0.02);
        for (let k = 0; k <= bays; k++) {
          const x = Math.min((k / bays) * length, length - 0.16);
          face(x, x + 0.16, level, top, beam, 0.02);
        }
        if (bays > 1 && length > 4) {
          slant(0.16, Math.min(length / bays, 1.4), level + 0.16, top);
          slant(length - 0.32, Math.max(length - length / bays, length - 1.56), level + 0.16, top);
        }
      }
      face(0, length, height - 0.38, height - 0.22, beam, 0.02);
    }
    if (panels) {
      const joint = wall.clone().multiplyScalar(0.62);
      for (let level = 2.8; level < height - 0.3; level += 2.8) face(0, length, level, level + 0.05, joint, 0.012);
      for (let x = 3.6; x < length - 0.3; x += 3.6) face(x, x + 0.05, 0.55, height - 0.22, joint, 0.012);
    }
    const windows = Math.floor(length / gap);
    const doorAt = i === 0 && windows ? Math.floor(random() * windows) : -1;
    for (let floor = 0.9; floor + tall < height; floor += 3) {
      for (let w = 0; w < windows; w++) {
        const middle = ((w + 0.5) / windows) * length;
        const [left, right] = [middle - width / 2, middle + width / 2];
        if (floor < 1 && w === doorAt) {
          face(left - 0.08, right + 0.08, 0, 2.35, frame, 0.06);
          face(left, right, 0, 2.25, door, 0.07);
          if (fine) ledge(left - 0.3, right + 0.3, 0.12, 0.35, stone);
          continue;
        }
        const pane = glass.clone().multiplyScalar(0.75 + detail() * 0.5);
        face(left - 0.1, right + 0.1, floor - 0.12, floor + tall + 0.1, frame, 0.04);
        if (fine && small) face(left, right, floor + tall - 0.07, floor + tall, reveal, 0.045);
        face(left, middle - 0.03, floor, floor + tall, pane, 0.05, GLASS);
        face(middle + 0.03, right, floor, floor + tall, pane, 0.05, GLASS);
        if (detail() < 0.35) face(left + 0.02, right - 0.02, floor + tall * 0.62, floor + tall - 0.02, curtain, 0.045);
        if (fine && small) ledge(left - 0.14, right + 0.14, floor - 0.12, 0.13, stone, false);
        if (fine && small) face(left, right, floor + tall * 0.66, floor + tall * 0.66 + 0.05, frame, 0.055);
        if (fine && small && masonry === PLASTER) face(left - 0.16, right + 0.16, floor + tall + 0.1, floor + tall + 0.28, course, 0.02);
        if (theme.shutter !== null) {
          face(left - 0.1 - width * 0.42, left - 0.14, floor - 0.05, floor + tall + 0.05, shutter, 0.07);
          face(right + 0.14, right + 0.1 + width * 0.42, floor - 0.05, floor + tall + 0.05, shutter, 0.07);
        }
      }
      if (theme.balcony !== null && floor > 3 && length > 6) {
        face(length * 0.08, length * 0.92, floor - 0.35, floor - 0.2, wood, 0.55);
        face(length * 0.08, length * 0.92, floor + 0.2, floor + 0.32, wood, 0.55);
        for (let post = length * 0.08; theme.gabled && post < length * 0.92; post += 0.45) face(post, post + 0.12, floor - 0.2, floor + 0.2, wood, 0.54);
      }
    }
  });
  surface.dry();
  if (!theme.gabled || points.length > 9 || height >= 14) return flatRoof(surface, points, base + height, wall, roof, masonry);
  const downpipes = fine && points.length <= 6 ? points : [];
  const centre = points.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(points.length);
  const eaves = points.map((p) => p.clone().add(p.clone().sub(centre).setLength(theme.style === "chalet" && fine && small ? 1.1 : 0.45)));
  const smallest = Math.min(...points.map((p) => p.distanceTo(centre)));
  const fascia = roof.clone().multiplyScalar(0.55);
  const top = base + height;
  points.forEach((p, i) => {
    const next = (i + 1) % points.length;
    surface.quad(at(p, top), at(points[next], top), at(eaves[i], top), at(eaves[next], top), plinth.clone().multiplyScalar(0.6));
    surface.quad(at(eaves[i], top - 0.16), at(eaves[i], top + 0.04), at(eaves[next], top - 0.16), at(eaves[next], top + 0.04), fascia);
    if (!fine) return;
    const out = eaves[i].clone().sub(points[i]).setLength(0.1);
    const [g, h] = [eaves[i].clone().add(out), eaves[next].clone().add(eaves[next].clone().sub(points[next]).setLength(0.1))];
    surface.quad(at(g, top - 0.12), at(g, top + 0.02), at(h, top - 0.12), at(h, top + 0.02), metal);
    surface.quad(at(eaves[i], top - 0.12), at(g, top - 0.12), at(eaves[next], top - 0.12), at(h, top - 0.12), metal.clone().multiplyScalar(0.7));
  });
  downpipes.forEach((corner, i) => {
    if (i % 2) return;
    const out = corner.clone().sub(centre).setLength(0.08);
    const side = new THREE.Vector2(-out.y, out.x).setLength(0.05);
    const pipe = corner.clone().add(out);
    for (const offset of [side, side.clone().negate()]) surface.quad(at(pipe.clone().add(offset), base - 0.2), at(pipe.clone().add(offset), top - 0.1), at(pipe.clone().addScaledVector(out, 0.6), base - 0.2), at(pipe.clone().addScaledVector(out, 0.6), top - 0.1), metal);
  });
  if (points.length === 4) gable(surface, eaves, top, theme.style === "chalet" && fine && floors > 1 ? timber : wall, roof, masonry, theme.style === "chalet" ? 0.15 : 0.22, theme.style === "chalet" && fine && small ? points : eaves);
  else hip(surface, eaves, centre, top, Math.min(smallest * 0.45, 2.6), roof);
  if (random() < 0.7) chimney(surface, centre, top, Math.min(smallest * 0.4, 2.2) + 0.9, wall, plinth, masonry);
}

function flatRoof(surface: Surface, points: THREE.Vector2[], top: number, wall: THREE.Color, roof: THREE.Color, masonry: Facade) {
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(points, [])) surface.triangle(at(points[a], top), at(points[c], top), at(points[b], top), roof);
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    surface.quad(at(p, top), at(p, top + 0.45), at(q, top), at(q, top + 0.45), wall, undefined, masonry);
  });
}

function hip(surface: Surface, eaves: THREE.Vector2[], centre: THREE.Vector2, bottom: number, rise: number, roof: THREE.Color) {
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  const inner = eaves.map((p) => p.clone().lerp(centre, 0.6));
  const shade = roof.clone().multiplyScalar(0.86);
  eaves.forEach((p, i) => {
    const next = (i + 1) % eaves.length;
    surface.quad(at(p, bottom), at(eaves[next], bottom), at(inner[i], bottom + rise), at(inner[next], bottom + rise), i % 2 ? shade : roof, undefined, TILES);
  });
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(inner, [])) surface.triangle(at(inner[a], bottom + rise), at(inner[c], bottom + rise), at(inner[b], bottom + rise), roof);
}

function chimney(surface: Surface, centre: THREE.Vector2, bottom: number, height: number, wall: THREE.Color, cap: THREE.Color, masonry: Facade) {
  const corners = [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]].map(([x, z]) => new THREE.Vector2(centre.x + x + 0.9, centre.y + z));
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4];
    surface.quad(at(p, bottom), at(p, bottom + height), at(q, bottom), at(q, bottom + height), wall, undefined, masonry);
  });
  surface.quad(at(corners[0], bottom + height), at(corners[1], bottom + height), at(corners[3], bottom + height), at(corners[2], bottom + height), cap);
}

function gable(surface: Surface, corners: THREE.Vector2[], eaves: number, wall: THREE.Color, roof: THREE.Color, masonry: Facade, pitch = 0.22, walls = corners) {
  const first = corners[0].distanceTo(corners[1]) + corners[2].distanceTo(corners[3]);
  const second = corners[1].distanceTo(corners[2]) + corners[3].distanceTo(corners[0]);
  const [a, b, c, d] = first >= second ? corners : [corners[1], corners[2], corners[3], corners[0]];
  const [wa, wb, wc, wd] = first >= second ? walls : [walls[1], walls[2], walls[3], walls[0]];
  const rise = Math.min(Math.min(first, second) * pitch, 3.5);
  const at = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y);
  const start = at(a.clone().add(d).multiplyScalar(0.5), eaves + rise);
  const end = at(b.clone().add(c).multiplyScalar(0.5), eaves + rise);
  surface.quad(at(a, eaves), at(b, eaves), start, end, roof, undefined, TILES);
  surface.quad(at(c, eaves), at(d, eaves), end, start, roof.clone().multiplyScalar(0.86), undefined, TILES);
  const [inStart, inEnd] = [at(wa.clone().add(wd).multiplyScalar(0.5), eaves + rise), at(wb.clone().add(wc).multiplyScalar(0.5), eaves + rise)];
  surface.triangle(at(wd, eaves), at(wa, eaves), inStart, wall, undefined, masonry);
  surface.triangle(at(wb, eaves), at(wc, eaves), inEnd, wall, undefined, masonry);
  const ridge = roof.clone().multiplyScalar(0.72);
  const across = new THREE.Vector3(a.x - d.x, 0, a.y - d.y).setLength(0.13);
  const lift = new THREE.Vector3(0, 0.09, 0);
  surface.quad(start.clone().add(across), start.clone().add(lift), end.clone().add(across), end.clone().add(lift), ridge);
  surface.quad(start.clone().add(lift), start.clone().sub(across), end.clone().add(lift), end.clone().sub(across), ridge.clone().multiplyScalar(0.86));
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
  } else {
    box(18, 4, 18, 0, 2, 0, 0xb06a54);
    round(7, 7, 5, 0, 6.5, stone);
    round(2.6, 3.4, 46, 0, 32, stone);
    for (const y of [20, 33, 46]) round(3.4, 3.4, 1.2, 0, y, gold);
    round(0.4, 2.2, 7, 0, 58.5, gold);
    box(6, 1, 1, 0, 62, 0, gold);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

interface Content {
  tiles: TerrainTile[];
  buildings: Scenery["buildings"];
  walls: THREE.Vector3[][];
  sides: { w: number; points: THREE.Vector3[] }[];
  ridden: THREE.Vector3[][];
  trees: Scenery["trees"];
}

interface Cell {
  centre: THREE.Vector2;
  half: number;
  content: Content;
  group: THREE.Group | null;
  geometries: THREE.BufferGeometry[];
  trees: { mesh: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; x: number; z: number }[];
  verge: THREE.InstancedMesh[];
}

const empty = (): Content => ({ tiles: [], buildings: [], walls: [], sides: [], ridden: [], trees: [] });

export class RealScenery {
  private cells = new Map<string, Cell>();
  private reach: number;
  private road: THREE.MeshStandardMaterial;
  private built: THREE.MeshStandardMaterial;
  private theme: Theme;
  private town = new Set<number>();
  private ground: GroundHeight;

  constructor(
    private scene: THREE.Scene,
    data: Scenery,
    private kit: SceneryKit,
    private options: { ahead: number; density: number; shadows: boolean },
  ) {
    this.reach = options.ahead * 1.8;
    this.theme = themeFor(data.theme);
    this.ground = new GroundHeight(data.terrain.tiles);
    this.road = surface("road", kit.smooth, kit.asphalt, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, kit.fine);
    this.built = surface("wall", kit.smooth, kit.grass, { side: THREE.DoubleSide }, kit.fine);
    this.sort(data);
    for (const mark of data.landmarks) {
      const mesh = new THREE.Mesh(landmarkGeometry(mark.kind), this.kit.solid);
      mesh.position.set(mark.x, mark.y, mark.z);
      mesh.castShadow = options.shadows;
      this.scene.add(mesh);
    }
  }

  private cell(x: number, z: number, size = CELL_METRES): Cell {
    const [i, j] = [Math.floor(x / size), Math.floor(z / size)];
    const key = `${size}:${i},${j}`;
    let found = this.cells.get(key);
    if (!found) {
      found = { centre: new THREE.Vector2((i + 0.5) * size, (j + 0.5) * size), half: size / 2, content: empty(), group: null, geometries: [], trees: [], verge: [] };
      this.cells.set(key, found);
    }
    return found;
  }

  private sort(data: Scenery) {
    for (const tile of data.terrain.tiles) {
      const size = tile.n * tile.step;
      this.cell(tile.x + size / 2, tile.z + size / 2, size).content.tiles.push(tile);
    }
    for (const item of data.buildings) {
      this.cell(item.p[0], item.p[1]).content.buildings.push(item);
      this.town.add(townKey(item.p[0], item.p[1]));
    }
    for (const wall of data.walls) {
      const points = triples(wall.p);
      this.cell(points[0].x, points[0].z).content.walls.push(points);
    }
    const ridden = triples(data.road);
    const covered = clearance(ridden);
    for (const side of data.roads) {
      for (const points of runs(triples(side.p), (point) => !covered(point))) {
        this.cell(points[0].x, points[0].z).content.sides.push({ w: side.w, points });
      }
    }
    const beyond = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().multiplyScalar(2).sub(b);
    const padded = ridden.length > 1 ? [beyond(ridden[0], ridden[1]), ...ridden, beyond(ridden[ridden.length - 1], ridden[ridden.length - 2])] : [];
    for (let start = 0; start + 3 < padded.length; start += 32) {
      const part = padded.slice(start, start + 35);
      this.cell(part[1].x, part[1].z).content.ridden.push(part);
    }
    for (const tree of data.trees) this.cell(tree[0], tree[1]).content.trees.push(tree);
    const built = footprints(data);
    const streets = clearance(data.roads.flatMap((side) => triples(side.p)));
    const planted = [
      ...gardens(data, built, [covered, streets], this.theme.gardens),
      ...(this.theme.avenue === null ? [] : avenue(ridden, this.theme.avenue, [built, streets])),
    ];
    for (const tree of planted) this.cell(tree[0], tree[1]).content.trees.push(tree);
  }

  private build(cell: Cell) {
    const group = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, cast: boolean) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = !cast;
      cell.geometries.push(geometry);
      group.add(mesh);
    };
    const { tiles, buildings, walls, sides, ridden } = cell.content;
    for (const tile of tiles) add(terrainGeometry(tile, this.theme), this.kit.ground, false);

    const solid = new Surface(true);
    const random = seeded(Math.round(cell.centre.x * 13 + cell.centre.y));
    for (const item of buildings) building(solid, item.p, item.h, item.y, this.theme, random, this.kit.fine, this.footing(item.p, item.y));
    const stone = new THREE.Color(this.theme.stone);
    const up = new THREE.Vector3(0, 0.9, 0);
    for (const corners of walls) {
      for (let i = 0; i + 1 < corners.length; i++) {
        const [a, b] = [corners[i], corners[i + 1]];
        solid.quad(a, a.clone().add(up), b, b.clone().add(up), stone);
      }
    }
    if (!solid.empty) add(solid.build(), this.built, this.options.shadows);

    const paved = new Surface();
    const grey = new THREE.Color(0x585b60);
    for (const side of sides) ribbon(paved, side.points, -side.w / 2, side.w / 2, 0.25, grey);
    const asphalt = new THREE.Color(0x56585c);
    const white = new THREE.Color(0xe9e9e4);
    const verge = new THREE.Color(this.theme.verge).multiplyScalar(0.66);
    for (const part of ridden) {
      const middle = part[Math.floor(part.length / 2)];
      const beside = new THREE.Color(this.theme.ground[this.ground.kind(middle.x, middle.z) ?? 0] ?? this.theme.ground[0]).multiplyScalar(0.72);
      ribbon(paved, part, -HALF_ROAD - SHOULDER_METRES, -HALF_ROAD, 0.03, beside, 0, 1, verge);
      ribbon(paved, part, HALF_ROAD, HALF_ROAD + SHOULDER_METRES, 0.03, verge, 0, 1, beside);
      ribbon(paved, part, -HALF_ROAD, HALF_ROAD, 0.05, asphalt, 0, 1);
      for (const edge of [-HALF_ROAD + 0.25, HALF_ROAD - 0.37]) ribbon(paved, part, edge, edge + 0.12, 0.08, white, 0, 1);
      ribbon(paved, part, -0.07, 0.07, 0.08, white, 2, 1);
    }
    if (!paved.empty) add(paved.build(), this.road, false);
    if (this.kit.fine) this.furnish(cell, group, add);

    this.plant(cell, group);
    this.dress(cell, group);
    cell.group = group;
    this.scene.add(group);
  }

  private footing(ring: number[], base: number): number {
    let lowest = base;
    for (let i = 0; i < ring.length; i += 2) lowest = Math.min(lowest, this.ground.at(ring[i], ring[i + 1]) ?? base);
    return Math.min(Math.max(base - lowest + 0.6, 1), 14);
  }

  private shadeUnder(x: number, z: number, fallback: number, radius: number): THREE.Matrix4 {
    const [sx, sz] = [x - SHADE_AWAY.x * radius * 0.5, z - SHADE_AWAY.z * radius * 0.5];
    const y = this.ground.at(sx, sz) ?? fallback;
    const normal = new THREE.Vector3(y - (this.ground.at(sx + 1, sz) ?? y), 1, y - (this.ground.at(sx, sz + 1) ?? y)).normalize();
    const along = SHADE_AWAY.clone().addScaledVector(normal, -SHADE_AWAY.dot(normal)).normalize();
    const turned = new THREE.Matrix4().makeBasis(along, normal, new THREE.Vector3().crossVectors(along, normal));
    return new THREE.Matrix4().compose(new THREE.Vector3(sx, y + SHADE_LIFT, sz), new THREE.Quaternion().setFromRotationMatrix(turned), new THREE.Vector3(radius * 1.3, 1, radius));
  }

  private inTown(x: number, z: number): boolean {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (this.town.has(townKey(x + a * TOWN_METRES, z + b * TOWN_METRES))) return true;
    return false;
  }

  private furnish(cell: Cell, group: THREE.Group, add: (geometry: THREE.BufferGeometry, material: THREE.Material, cast: boolean) => void) {
    const { posts, barrier, lamps } = this.theme.roadside;
    const random = seeded(Math.round(cell.centre.x * 5 + cell.centre.y * 11));
    const rails = new Surface();
    const walls = new Surface(true);
    const markers: [THREE.Matrix4, THREE.Color][] = [];
    const lights: [THREE.Matrix4, THREE.Color][] = [];
    const dummy = new THREE.Object3D();
    const white = new THREE.Color(1, 1, 1);
    const stone = new THREE.Color(this.theme.stone);
    for (const part of cell.content.ridden) {
      const last = Math.min(part.length - 2, PART_POINTS + 1);
      const across = part.map((_, i) => {
        const [a, b] = [part[Math.max(i - 1, 0)], part[Math.min(i + 1, part.length - 1)]];
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return new THREE.Vector3(-(b.z - a.z) / length, 0, (b.x - a.x) / length);
      });
      const at = (i: number, offset: number, height = 0) => part[i].clone().addScaledVector(across[i], offset).setY(part[i].y + height);
      for (const side of [-1, 1]) {
        const steep = part.map((point, i) => {
          const near = this.ground.at(at(i, side * (HALF_ROAD + 8)).x, at(i, side * (HALF_ROAD + 8)).z);
          const far = this.ground.at(at(i, side * (HALF_ROAD + 14)).x, at(i, side * (HALF_ROAD + 14)).z);
          return near !== null && far !== null && point.y - Math.min(near, far) > DROP_METRES;
        });
        const guarded = steep.map((_, i) => steep.slice(Math.max(i - 1, 0), i + 2).some(Boolean));
        const offset = side * (HALF_ROAD + 0.55);
        for (let i = 1; i < last; i++) {
          if (!guarded[i] || !guarded[i + 1]) continue;
          if (barrier === "rail") {
            const profile: [number, number][] = [[0, 0.79], [0.06, 0.72], [0.06, 0.6], [0, 0.53]];
            const bright = new THREE.Color(0xb9bec2).multiplyScalar(0.92 + random() * 0.12);
            for (let k = 0; k + 1 < profile.length; k++) {
              const [[o1, h1], [o2, h2]] = [profile[k], profile[k + 1]];
              rails.quad(at(i, offset + side * o1, h1), at(i, offset + side * o2, h2), at(i + 1, offset + side * o1, h1), at(i + 1, offset + side * o2, h2), bright);
            }
            const foot = at(i, offset + side * 0.16);
            const ground = this.ground.at(foot.x, foot.z) ?? foot.y;
            box(rails, foot, across[i], 0.1, 0.1, ground - 0.3, part[i].y + 0.76, new THREE.Color(0x8f959a));
          } else {
            stones(walls, at(i, offset + side * 0.2), at(i + 1, offset + side * 0.2), across[i], 0.45, 0.62, stone, random);
          }
        }
        for (let i = 1; i < last; i++) {
          const spot = at(i, side * (HALF_ROAD + 0.7));
          if (posts && !guarded[i] && i % POST_POINTS === 1 && !this.inTown(spot.x, spot.z)) {
            dummy.position.set(spot.x, (this.ground.at(spot.x, spot.z) ?? spot.y) - 0.05, spot.z);
            dummy.rotation.set(0, Math.atan2(across[i].z, -across[i].x), 0);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            markers.push([dummy.matrix.clone(), white]);
          }
          if (lamps && i % LAMP_POINTS === (side > 0 ? 1 : LAMP_POINTS / 2 + 1)) {
            const foot = at(i, side * (HALF_ROAD + 1.1));
            dummy.position.set(foot.x, (this.ground.at(foot.x, foot.z) ?? foot.y) - 0.05, foot.z);
            dummy.rotation.set(0, Math.atan2(side * across[i].z, -side * across[i].x), 0);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            lights.push([dummy.matrix.clone(), white]);
          }
        }
      }
    }
    if (!rails.empty) add(rails.build(), this.kit.metal, this.options.shadows);
    if (!walls.empty) add(walls.build(), this.built, this.options.shadows);
    for (const [geometry, placed] of [[this.kit.delineator, markers], [this.kit.lamp, lights]] as const) {
      if (!placed.length) continue;
      const mesh = this.instances(geometry, placed, this.kit.solid);
      mesh.castShadow = this.options.shadows;
      cell.verge.push(mesh);
      group.add(mesh);
    }
  }

  private plant(cell: Cell, group: THREE.Group) {
    const random = seeded(Math.round(cell.centre.x * 31 + cell.centre.y));
    const extra = seeded(Math.round(cell.centre.x * 17 + cell.centre.y * 5));
    const kinds = new Map<string, { shape: TreeShape; variant: number; x: number; z: number; placed: [THREE.Matrix4, THREE.Color][] }>();
    const dummy = new THREE.Object3D();
    const shades: [THREE.Matrix4, THREE.Color][] = [];
    const white = new THREE.Color(1, 1, 1);
    const put = (shape: TreeShape, variant: number, x: number, z: number, fallback: number, scale: THREE.Vector3, lean: number, tint: THREE.Color) => {
      if (!this.options.shadows && CROWN[shape]) shades.push([this.shadeUnder(x, z, fallback, CROWN[shape] * scale.x), white]);
      dummy.position.set(x, (this.ground.at(x, z) ?? fallback) - 0.12, z);
      dummy.scale.copy(scale);
      dummy.rotation.set((extra() - 0.5) * lean, extra() * Math.PI * 2, (extra() - 0.5) * lean);
      dummy.updateMatrix();
      const [i, j] = [Math.floor(x / BLOCK_METRES), Math.floor(z / BLOCK_METRES)];
      const key = `${shape}:${variant}:${i},${j}`;
      const block = kinds.get(key) ?? { shape, variant, x: (i + 0.5) * BLOCK_METRES, z: (j + 0.5) * BLOCK_METRES, placed: [] };
      block.placed.push([dummy.matrix.clone(), tint]);
      kinds.set(key, block);
    };
    for (const [x, z, kind, y] of cell.content.trees) {
      if (random() > this.options.density) continue;
      const shape: TreeShape = kind === 3 ? "rock" : kind === 2 ? "bush" : kind === 1 ? this.theme.trees.single : this.mix(random());
      const size = (kind >= 2 ? 1.2 : this.theme.trees.treeScale) * (0.6 + random() * 0.8);
      const [wide, tall] = kind === 3 ? [1, 1] : [0.85 + random() * 0.3, 0.85 + random() * 0.35];
      const brightness = 0.82 + random() * 0.36;
      const variant = this.kit.fine && kind <= 1 && VARIANTS.has(shape) && extra() < 0.5 ? 1 : 0;
      const hue = patchiness(x, z) * 0.6 + (extra() - 0.5) * 0.8;
      put(shape, variant, x, z, y - 0.2, new THREE.Vector3(size * wide, size * tall, size * wide), kind === 3 ? 0 : 0.1, kind === 3 ? leafTint(brightness, 0) : leafTint(brightness, hue));
      if (kind !== 0 || !this.kit.fine) continue;
      if (extra() < 0.55) {
        const angle = extra() * Math.PI * 2;
        const away = 2 + extra() * 2.5;
        const bush = 0.8 + extra() * 0.9;
        put("bush", 0, x + Math.cos(angle) * away, z + Math.sin(angle) * away, y - 0.2, new THREE.Vector3(bush, bush * (0.8 + extra() * 0.5), bush), 0.15, leafTint(0.75 + extra() * 0.3, hue + 0.3));
      }
      if (extra() < 0.3) {
        const angle = extra() * Math.PI * 2;
        const away = 3 + extra() * 3;
        const young = size * (0.35 + extra() * 0.25);
        put(shape, 0, x + Math.cos(angle) * away, z + Math.sin(angle) * away, y - 0.2, new THREE.Vector3(young, young * (0.9 + extra() * 0.3), young), 0.12, leafTint(0.85 + extra() * 0.3, hue - 0.2));
      }
    }
    for (const { shape, variant, x, z, placed } of kinds.values()) {
      const [near, far] = this.shapes(shape, variant);
      const mesh = this.instances(far, placed, shape === "rock" ? this.kit.solid : this.kit.foliage);
      mesh.castShadow = this.options.shadows;
      cell.trees.push({ mesh, near, far, x, z });
      group.add(mesh);
    }
    if (shades.length) {
      const mesh = this.instances(this.kit.patch, shades, this.kit.shade);
      mesh.renderOrder = 1;
      cell.verge.push(mesh);
      group.add(mesh);
    }
  }

  private dress(cell: Cell, group: THREE.Group) {
    const random = seeded(Math.round(cell.centre.x * 7 + cell.centre.y * 3));
    const tufts: [THREE.Matrix4, THREE.Color][] = [];
    const flowers: [THREE.Matrix4, THREE.Color][] = [];
    const dummy = new THREE.Object3D();
    const grass = new THREE.Color(this.theme.ground[0]);
    const bloom = new THREE.Color(this.theme.flowers ?? 0);
    const share = this.theme.tufts * this.options.density;
    for (const part of cell.content.ridden) {
      for (let i = 1; i + 2 < part.length; i++) {
        const [a, b] = [part[i], part[i + 1]];
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const count = Math.round(length * 3.5 * share);
        for (let n = 0; n < count; n++) {
          const along = random();
          const aside = (random() < 0.5 ? -1 : 1) * (HALF_ROAD + 0.35 + random() ** 1.6 * 7);
          dummy.position.lerpVectors(a, b, along);
          dummy.position.x -= ((b.z - a.z) / length) * aside;
          dummy.position.z += ((b.x - a.x) / length) * aside;
          dummy.position.y = (this.ground.at(dummy.position.x, dummy.position.z) ?? dummy.position.y) - 0.03;
          dummy.scale.setScalar(0.7 + random() * 0.9);
          dummy.rotation.set(0, random() * Math.PI * 2, 0);
          dummy.updateMatrix();
          tufts.push([dummy.matrix.clone(), grass.clone().multiplyScalar(0.8 + random() * 0.45)]);
          if (this.theme.flowers !== null && Math.sin(dummy.position.x * 0.21) * Math.cos(dummy.position.z * 0.17) > 0.55) flowers.push([dummy.matrix.clone(), bloom]);
        }
      }
    }
    const meadow: [THREE.Matrix4, THREE.Color][] = [];
    for (const part of cell.content.ridden) {
      for (let i = 1; i + 2 < part.length; i++) {
        const [a, b] = [part[i], part[i + 1]];
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const count = Math.round(length * (this.kit.fine ? 34 * share : LOW_MEADOW_PER_METRE * this.theme.tufts));
        for (let n = 0; n < count; n++) {
          const along = random();
          const aside = (random() < 0.5 ? -1 : 1) * (HALF_ROAD + 0.5 + random() ** 1.5 * (this.kit.fine ? MEADOW_REACH : LOW_MEADOW_REACH));
          dummy.position.lerpVectors(a, b, along);
          dummy.position.x -= ((b.z - a.z) / length) * aside;
          dummy.position.z += ((b.x - a.x) / length) * aside;
          if (random() > (GRASSY[this.ground.kind(dummy.position.x, dummy.position.z) ?? -1] ?? 0)) continue;
          dummy.position.y = (this.ground.at(dummy.position.x, dummy.position.z) ?? dummy.position.y) - 0.04;
          const spread = this.kit.fine ? 1.1 + random() * 0.9 : 1.3 + random() * 0.9;
          dummy.scale.set(spread, (this.kit.fine ? 0.7 : 0.5) + random() * (this.kit.fine ? 0.8 : 0.5), spread * (0.85 + random() * 0.3));
          dummy.rotation.set(0, random() * Math.PI * 2, 0);
          dummy.updateMatrix();
          const patch = patchiness(dummy.position.x, dummy.position.z);
          const tint = grass.clone().multiplyScalar((this.kit.fine ? 0.62 : 0.74) + random() * 0.3);
          meadow.push([dummy.matrix.clone(), tint.multiply(new THREE.Color(1 + 0.16 * patch, 1 + 0.06 * patch, 1 - 0.3 * Math.max(patch, 0)))]);
        }
      }
    }
    if (this.kit.fine) {
      for (const part of cell.content.ridden) {
        for (let i = 1; i + 2 < part.length; i++) {
          const [a, b] = [part[i], part[i + 1]];
          const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const count = Math.round(length * CARPET_DENSITY * CARPET_METRES * 2 * share);
          for (let n = 0; n < count; n++) {
            const along = random();
            const aside = (random() < 0.5 ? -1 : 1) * (HALF_ROAD + 0.45 + random() * CARPET_METRES);
            dummy.position.lerpVectors(a, b, along);
            dummy.position.x -= ((b.z - a.z) / length) * aside;
            dummy.position.z += ((b.x - a.x) / length) * aside;
            if (random() > (GRASSY[this.ground.kind(dummy.position.x, dummy.position.z) ?? -1] ?? 0)) continue;
            dummy.position.y = (this.ground.at(dummy.position.x, dummy.position.z) ?? dummy.position.y) - 0.05;
            const spread = 0.9 + random() * 0.6;
            dummy.scale.set(spread, 0.5 + random() * 0.5, spread * (0.85 + random() * 0.3));
            dummy.rotation.set(0, random() * Math.PI * 2, 0);
            dummy.updateMatrix();
            const patch = patchiness(dummy.position.x, dummy.position.z);
            const tint = grass.clone().multiplyScalar(0.6 + random() * 0.3);
            meadow.push([dummy.matrix.clone(), tint.multiply(new THREE.Color(1 + 0.16 * patch, 1 + 0.06 * patch, 1 - 0.3 * Math.max(patch, 0)))]);
          }
        }
      }
    }
    if (!this.kit.fine) tufts.length = 0;
    for (const [geometry, placed, material] of [[this.kit.tuft, tufts, this.kit.blades], [this.kit.flower, flowers, this.kit.blades], [this.kit.meadow, meadow, this.kit.grassland]] as const) {
      if (!placed.length) continue;
      const mesh = this.instances(geometry, placed, material);
      cell.verge.push(mesh);
      group.add(mesh);
    }
  }

  private instances(geometry: THREE.BufferGeometry, placed: [THREE.Matrix4, THREE.Color][], material: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, placed.length);
    placed.forEach(([matrix, colour], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colour);
    });
    mesh.computeBoundingSphere();
    return mesh;
  }

  private mix(share: number): TreeKind {
    let left = share;
    for (const [kind, weight] of this.theme.trees.forest) if ((left -= weight) <= 0) return kind;
    return this.theme.trees.forest[0][0];
  }

  private shapes(shape: TreeShape, variant = 0): [THREE.BufferGeometry, THREE.BufferGeometry] {
    const k = this.kit;
    if (variant) {
      const alternates: Partial<Record<TreeShape, [THREE.BufferGeometry, THREE.BufferGeometry]>> = {
        pine: [k.pineB, k.pineBFar],
        spruce: [k.spruceB, k.spruceBFar],
        leafy: [k.oakB, k.oakBFar],
        olive: [k.oliveB, k.oliveBFar],
        scots: [k.scotsB, k.scotsBFar],
      };
      const alternate = alternates[shape];
      if (alternate) return alternate;
    }
    const all: Record<TreeShape, [THREE.BufferGeometry, THREE.BufferGeometry]> = {
      pine: [k.pine, k.pineFar],
      spruce: [k.spruce, k.spruceFar],
      leafy: [k.oak, k.oakFar],
      olive: [k.olive, k.oliveFar],
      cypress: [k.cypress, k.cypressFar],
      scots: [k.scots, k.scotsFar],
      bush: [k.bush, k.bushFar],
      rock: [k.rock, k.rock],
    };
    return all[shape];
  }

  private drop(cell: Cell) {
    if (!cell.group) return;
    this.scene.remove(cell.group);
    cell.trees.forEach(({ mesh }) => mesh.dispose());
    cell.verge.forEach((mesh) => mesh.dispose());
    cell.geometries.forEach((geometry) => geometry.dispose());
    cell.trees = [];
    cell.verge = [];
    cell.geometries = [];
    cell.group = null;
  }

  update(position: THREE.Vector3, limit = 3) {
    const wanted: [number, Cell][] = [];
    for (const cell of this.cells.values()) {
      const dx = Math.max(Math.abs(cell.centre.x - position.x) - cell.half, 0);
      const dz = Math.max(Math.abs(cell.centre.y - position.z) - cell.half, 0);
      const away = Math.hypot(dx, dz);
      if (away > this.reach * 1.3) this.drop(cell);
      else if (!cell.group && away < this.reach) wanted.push([away, cell]);
      for (const { mesh, near, far, x, z } of cell.trees) {
        const gap = Math.hypot(Math.max(Math.abs(x - position.x) - BLOCK_METRES / 2, 0), Math.max(Math.abs(z - position.z) - BLOCK_METRES / 2, 0));
        mesh.visible = away < this.reach * 0.6;
        mesh.geometry = gap < Math.max(DETAIL_METRES * this.options.density, LOW_DETAIL_METRES) ? near : far;
      }
      cell.verge.forEach((mesh) => (mesh.visible = away < NEAR_METRES));
    }
    wanted.sort((a, b) => a[0] - b[0]);
    for (const [, cell] of wanted.slice(0, limit)) this.build(cell);
  }

  reduce() {
    this.reach *= 0.6;
  }

  get size() {
    let loaded = 0;
    for (const cell of this.cells.values()) if (cell.group) loaded++;
    return loaded;
  }

  dispose() {
    for (const cell of this.cells.values()) this.drop(cell);
    this.road.dispose();
    this.built.dispose();
  }
}
