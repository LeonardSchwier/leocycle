import * as THREE from "three";

const SIZE = 64;

export function relief(height: (u: number, v: number) => number, strength: number): Uint8Array {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number) => height((((x % SIZE) + SIZE) % SIZE) / SIZE, (((y % SIZE) + SIZE) % SIZE) / SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      pixels.set([Math.round((-dx / length) * 127 + 128), Math.round((-dy / length) * 127 + 128), Math.round((1 / length) * 127 + 128), 255], (y * SIZE + x) * 4);
    }
  }
  return pixels;
}

function normalMap(pixels: Uint8Array, repeat: [number, number]): THREE.DataTexture {
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.repeat.set(...repeat);
  texture.needsUpdate = true;
  return texture;
}

export const knit = (u: number, v: number) => Math.abs(Math.sin(u * Math.PI * 8)) * (0.6 + 0.4 * Math.abs(Math.sin(v * Math.PI * 16 + (Math.floor(u * 8) % 2) * 1.2)));

export const twill = (u: number, v: number) => {
  const [x, y] = [Math.floor(u * 8), Math.floor(v * 8)];
  const over = (x + y) % 4 < 2;
  const inside = over ? Math.sin(((u * 8) % 1) * Math.PI) : Math.sin(((v * 8) % 1) * Math.PI);
  return 0.5 * inside;
};

export const wrapping = (u: number, v: number) => Math.abs(Math.sin((u * 2 + v * 4) * Math.PI));

export const knitted = (repeat: [number, number]) => normalMap(relief(knit, 2.2), repeat);
export const woven = (repeat: [number, number]) => normalMap(relief(twill, 3), repeat);
export const wrapped = (repeat: [number, number]) => normalMap(relief(wrapping, 1.6), repeat);
