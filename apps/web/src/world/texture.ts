import * as THREE from "three";
import { seeded } from "./path";

const SIZE = 128;
const BLOT = 64;

export function blot(): THREE.DataTexture {
  const pixels = new Uint8Array(BLOT * BLOT * 4);
  for (let i = 0; i < BLOT * BLOT; i++) {
    const away = Math.hypot((i % BLOT) + 0.5 - BLOT / 2, Math.floor(i / BLOT) + 0.5 - BLOT / 2) / (BLOT / 2);
    const cover = Math.min(Math.max((1 - away) / 0.62, 0), 1);
    pixels.set([255, 255, 255, Math.round(255 * cover * cover * (3 - 2 * cover))], i * 4);
  }
  const texture = new THREE.DataTexture(pixels, BLOT, BLOT);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function grain(seed: number, darkest: number, patches = 0): THREE.DataTexture {
  const random = seeded(seed);
  const coarse = Array.from({ length: 64 }, () => random());
  const at = (x: number, y: number) => coarse[(((y % 8) + 8) % 8) * 8 + (((x % 8) + 8) % 8)];
  const smooth = (x: number, y: number) => {
    const [i, j, fx, fy] = [Math.floor(x), Math.floor(y), x % 1, y % 1];
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    const mixed = random() * (1 - patches) + smooth(x / 16, y / 16) * patches;
    const value = Math.round(darkest + (255 - darkest) * mixed);
    pixels.set([value, value, value, 255], i * 4);
  }
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
