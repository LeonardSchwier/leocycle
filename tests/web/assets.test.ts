import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file));
const text = (file: string) => read(file).toString();
const size = (file: string) => {
  const bytes = read(file);
  if (bytes.readUInt16BE(0) !== 0xffd8) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  let at = 2;
  while (bytes[at + 1] < 0xc0 || bytes[at + 1] > 0xc2) at += 2 + bytes.readUInt16BE(at + 2);
  return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
};

describe("logo", () => {
  it("is rendered as PNGs with an alpha channel in the sizes the app needs", () => {
    const expected: Record<string, number> = { "assets/icons/leocycle.png": 512, "apps/web/public/icon-512.png": 512, "apps/web/public/icon-192.png": 192 };
    for (const [file, pixels] of Object.entries(expected)) {
      expect(size(file), file).toEqual([pixels, pixels]);
      expect(read(file).readUInt8(25), `${file} colour type`).toBe(6);
    }
  });

  it("is the favicon and opens the README", () => {
    expect(text("apps/web/public/favicon.svg")).toBe(text("assets/icons/leocycle.svg"));
    expect(text("README.md")).toMatch(/^<p align="center"><img src="assets\/icons\/leocycle\.svg"/);
  });
});

describe("README", () => {
  it("shows only images that exist, with 1280x800 screenshots and a twin for every light or dark one", () => {
    const files = [...text("README.md").matchAll(/(?:src|srcset)="(assets\/[^"]+)"/g)].map((match) => match[1]);
    expect(files.length).toBeGreaterThanOrEqual(9);
    for (const file of files) expect(existsSync(file), file).toBe(true);
    for (const file of files.filter((name) => name.startsWith("assets/screenshots/"))) {
      expect(size(file), file).toEqual([1280, 800]);
      const twin = file.replace(/-(light|dark)\.png$/, (_, theme) => `-${theme === "light" ? "dark" : "light"}.png`);
      expect(existsSync(twin), twin).toBe(true);
    }
  });
});

describe("screenshots", () => {
  it("keeps the 3D views as JPEG and the interface as PNG, at sensible sizes", () => {
    const files = [...text("README.md").matchAll(/(?:src|srcset)="(assets\/screenshots\/[^"]+)"/g)].map((match) => match[1]);
    for (const file of files) {
      const scene = /\/(welcome|ride-[a-z]+)\.jpg$/.test(file);
      expect(scene || file.endsWith(".png"), file).toBe(true);
      expect(read(file).length, file).toBeLessThan(scene ? 400_000 : 200_000);
    }
    expect(files.filter((file) => file.endsWith(".jpg"))).toHaveLength(6);
  });
});

describe("offline", () => {
  it("references no external origin in the page, the manifest or the service worker", () => {
    for (const file of ["apps/web/index.html", "apps/web/public/manifest.webmanifest", "apps/web/public/sw.js", "apps/web/src/styles.css"])
      expect(text(file), file).not.toMatch(/https?:\/\//);
  });
});
