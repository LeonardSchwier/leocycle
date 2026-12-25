import * as THREE from "three";
import { seeded } from "./path";

export const ATLAS = { width: 512, height: 512 };
export const SOLID: [number, number] = [0.02, 0.02];
export const BROAD: [number, number, number, number] = [0.06, 0.015, 0.47, 0.485];
export const NEEDLE: [number, number, number, number] = [0.53, 0.015, 0.97, 0.485];
export const FROND: [number, number, number, number] = [0.53, 0.515, 0.97, 0.985];

type Paint = (x: number, y: number, shade: number, warm?: number) => void;

function leaf(paint: Paint, cx: number, cy: number, length: number, angle: number, shade: number, warm = 0) {
  const width = length * 0.42;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const reach = Math.ceil(length / 2 + 1);
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const u = (dx * c + dy * s) / length;
      const v = (-dx * s + dy * c) / width;
      if (Math.abs(u) > 0.5) continue;
      const edge = Math.sin(Math.PI * (u + 0.5)) ** 0.8 * 0.5;
      if (Math.abs(v) > edge) continue;
      const rib = Math.abs(v) < 0.06 ? 0.82 : 1;
      paint(Math.round(cx + dx), Math.round(cy + dy), shade * rib * (0.88 + 0.12 * (1 - Math.abs(v) / Math.max(edge, 0.01))), warm);
    }
  }
}

function needle(paint: Paint, x0: number, y0: number, x1: number, y1: number, thickness: number, shade: number) {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const steps = Math.ceil(length * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    const r = thickness * (1 - t * 0.5);
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++)
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r + 0.25) paint(Math.round(x + dx), Math.round(y + dy), shade);
  }
}

export function leafPixels(): Uint8Array {
  const { width, height } = ATLAS;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) pixels.set([150, 160, 140, 0], i * 4);
  const random = seeded(71);
  const box = (area: [number, number, number, number]): Paint => {
    const [x0, y0, x1, y1] = [area[0] * width, area[1] * height, area[2] * width, area[3] * height];
    return (x, y, shade, warm = 0) => {
      if (x < x0 || y < y0 || x >= x1 || y >= y1) return;
      const value = Math.round(Math.min(Math.max(shade, 0), 1) * 255);
      pixels.set([Math.min(Math.max(value + warm * 16, 0), 255), Math.min(value + 6, 255), Math.max(value - 18 - warm * 12, 0), 255], (y * width + x) * 4);
    };
  };
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) pixels.set([255, 255, 255, 255], (y * width + x) * 4);
  const broad = box(BROAD);
  const [bx, by] = [((BROAD[0] + BROAD[2]) / 2) * width, ((BROAD[1] + BROAD[3]) / 2) * height];
  const radius = ((BROAD[2] - BROAD[0]) / 2) * width;
  for (let i = 0; i < 260; i++) {
    const away = Math.sqrt(random()) * radius * 0.9;
    const turn = random() * Math.PI * 2;
    const out = away / radius;
    leaf(broad, bx + Math.cos(turn) * away, by + Math.sin(turn) * away, 16 + random() * 12, turn + (random() - 0.5) * 1.6, (0.56 + 0.44 * out) * (0.78 + 0.22 * random()), random() * 2 - 1);
  }
  const sprig = box(NEEDLE);
  const [nx, ny] = [((NEEDLE[0] + NEEDLE[2]) / 2) * width, ((NEEDLE[1] + NEEDLE[3]) / 2) * height];
  for (let i = 0; i < 26; i++) {
    const turn = random() * Math.PI * 2;
    const from = random() * radius * 0.3;
    const to = radius * (0.6 + random() * 0.35);
    const [sx, sy] = [nx + Math.cos(turn) * from, ny + Math.sin(turn) * from];
    const [ex, ey] = [nx + Math.cos(turn) * to, ny + Math.sin(turn) * to];
    needle(sprig, sx, sy, ex, ey, 1.4, 0.35);
    for (let t = 0.1; t < 1; t += 0.045) {
      const [px, py] = [sx + (ex - sx) * t, sy + (ey - sy) * t];
      const shade = (0.55 + 0.4 * t) * (0.8 + 0.2 * random());
      for (const side of [-1, 1]) {
        const angle = turn + side * (0.75 + random() * 0.3);
        const size = 9 + random() * 4;
        needle(sprig, px, py, px + Math.cos(angle) * size, py + Math.sin(angle) * size, 0.95, shade);
      }
    }
  }
  const frond = box(FROND);
  const half = ((FROND[2] - FROND[0]) / 2) * width;
  const [fx, fy0, fy1] = [((FROND[0] + FROND[2]) / 2) * width, FROND[1] * height + 3, FROND[3] * height - 4];
  needle(frond, fx, fy0, fx, fy1, 2.2, 0.3);
  for (let t = 0.02; t < 0.97; t += 0.07) {
    const y = fy0 + (fy1 - fy0) * t;
    const span = half * 1.12 * Math.min(t / 0.16 + 0.42, 1) * (1 - t) ** 0.75 + 7;
    for (const side of [-1, 1]) {
      const lean = 0.8 + 0.2 * t + (random() - 0.5) * 0.2;
      const long = span * (0.82 + 0.3 * random());
      const [tx, ty] = [fx + side * Math.sin(lean) * long, Math.min(y + Math.cos(lean) * long, fy1)];
      needle(frond, fx, y, tx, ty, 1.5, 0.34);
      for (let along = 0.06; along < 1; along += 4 / Math.max(long, 4)) {
        const [px, py] = [fx + (tx - fx) * along, y + (ty - y) * along];
        const shade = (0.5 + 0.45 * along) * (0.84 + 0.16 * random());
        for (const turn of [-1, 1]) {
          const angle = Math.atan2(ty - y, tx - fx) + turn * (0.85 + random() * 0.3);
          const size = 7 + random() * 4;
          needle(frond, px, py, px + Math.cos(angle) * size, py + Math.sin(angle) * size, 1.15, shade);
        }
      }
    }
  }
  return pixels;
}

let atlas: THREE.DataTexture | null = null;

export function leafAtlas(): THREE.DataTexture {
  if (!atlas) {
    atlas = new THREE.DataTexture(leafPixels(), ATLAS.width, ATLAS.height);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
    atlas.magFilter = THREE.LinearFilter;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    atlas.generateMipmaps = true;
    atlas.anisotropy = 8;
    atlas.needsUpdate = true;
  }
  return atlas;
}

export const MEADOW = { width: 256, height: 128 };

export function meadowPixels(): Uint8Array {
  const { width, height } = MEADOW;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) pixels.set([120, 140, 100, 0], i * 4);
  const random = seeded(83);
  for (let i = 0; i < 230; i++) {
    const base = width * (0.5 + (random() - 0.5) * (0.35 + 0.6 * random()));
    const middle = 1 - Math.abs(base / width - 0.5) * 1.6;
    const tall = height * (0.25 + 0.73 * middle * random() ** 0.8);
    const lean = (base / width - 0.5) * tall * 0.9 + (random() - 0.5) * tall * 0.4;
    const thick = 1.3 + random() * 1.4;
    const tint = 0.75 + 0.25 * random();
    const steps = Math.ceil(tall * 1.5);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const [x, y] = [base + lean * t * t, tall * t];
      const r = thick * (1 - t * 0.85);
      const value = Math.round(255 * Math.min((0.55 + 0.45 * t) * tint, 1));
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y);
        if (Math.abs(dx) > r + 0.3 || px < 0 || px >= width || py >= height) continue;
        pixels.set([value, Math.min(value + 8, 255), Math.max(value - 30, 0), 255], (py * width + px) * 4);
      }
    }
  }
  return pixels;
}

let meadow: THREE.DataTexture | null = null;

export function meadowCard(): THREE.DataTexture {
  if (!meadow) {
    meadow = new THREE.DataTexture(meadowPixels(), MEADOW.width, MEADOW.height);
    meadow.colorSpace = THREE.SRGBColorSpace;
    meadow.wrapS = meadow.wrapT = THREE.ClampToEdgeWrapping;
    meadow.magFilter = THREE.LinearFilter;
    meadow.minFilter = THREE.LinearMipmapLinearFilter;
    meadow.generateMipmaps = true;
    meadow.anisotropy = 8;
    meadow.needsUpdate = true;
  }
  return meadow;
}
