import { Texture, TextureLoader } from "three";
import { loadPictures } from "../../apps/web/src/world/materials";
import { describe, expect, it, vi } from "vitest";
import { canvasRatio, dropFinish, nextDetail } from "../../apps/web/src/world/detail";
import { BLOOM, GRADE, PRESENT, SHADE } from "../../apps/web/src/world/post";
import { QUALITY, rideQuality, sharpest } from "../../apps/web/src/world/world";

describe("graphics quality", () => {
  it("loads colour maps alone on Low and releases them before a full-detail ride", () => {
    const load = vi.spyOn(TextureLoader.prototype, "load").mockImplementation(() => new Texture());
    try {
      const release = loadPictures(4, false);
      const urls = load.mock.calls.map(([url]) => url);
      release();
      expect(urls).toHaveLength(7);
      expect(urls.every((url) => url.includes("-colour.webp"))).toBe(true);
      load.mockClear();
      const finish = loadPictures(16, true);
      finish();
      expect(load).toHaveBeenCalledTimes(14);
    } finally {
      load.mockRestore();
    }
  });

  it("starts integrated laptops on Low before allocating the first frame", () => {
    const laptop = { deviceMemory: 8, hardwareConcurrency: 12 };
    const intel = "ANGLE (Intel, Mesa Intel(R) Graphics (RPL-U), OpenGL ES 3.2)";
    expect(rideQuality("auto", intel, laptop)).toBe("low");
    expect(rideQuality("auto", intel, { hardwareConcurrency: 16 })).toBe("low");
    expect(rideQuality("auto", "", laptop)).toBe("low");
    expect(rideQuality("auto", "", { hardwareConcurrency: 8 })).toBe("low");
    expect(rideQuality("balanced", intel, laptop)).toBe("balanced");
    expect(rideQuality("high", "llvmpipe", laptop)).toBe("low");
    expect(QUALITY.low.shadow).toBe(0);
    expect(sharpest(QUALITY.low, 2, 1920 * 1200)).toBe(0.75);
  });

  it("does not mistake the memory reporting cap alone for a small laptop", () => {
    expect(rideQuality("auto", "NVIDIA GeForce", { deviceMemory: 8, hardwareConcurrency: 8 })).toBe("auto");
    expect(rideQuality("auto", "Apple M3", { hardwareConcurrency: 8 })).toBe("auto");
    expect(rideQuality("auto", "", { deviceMemory: 8, hardwareConcurrency: 24 })).toBe("auto");
    expect(rideQuality("auto", "NVIDIA GeForce", { deviceMemory: 4 })).toBe("low");
  });

  it("offers automatic quality with sharper shadows and more scenery that holds 30 fps", () => {
    expect(QUALITY.auto.post).toBe(false);
    expect(QUALITY.auto.density).toBeGreaterThan(QUALITY.balanced.density);
    expect(QUALITY.auto.fps).toBe(QUALITY.balanced.fps);
    expect(QUALITY.auto.shadow).toBeGreaterThan(QUALITY.balanced.shadow);
    expect([QUALITY.low.post, QUALITY.balanced.post, QUALITY.high.post]).toEqual([false, false, true]);
  });

  it("drops the post-processing before it lowers the resolution", () => {
    expect(dropFinish(20, 30, true)).toBe(true);
    expect(dropFinish(28, 30, true)).toBe(false);
    expect(dropFinish(20, 30, false)).toBe(false);
    expect(nextDetail(20, 30, 1.5, { ratio: 1.5, step: 0 }).ratio).toBeLessThan(1.5);
  });

  it("keeps bloom to the sun and bright highlights", () => {
    expect(BLOOM.threshold).toBeGreaterThan(1);
    expect(BLOOM.strength).toBeLessThan(0.3);
    expect(GRADE.warmth).toBeLessThan(0.05);
  });

  it("shades corners and contacts on Automatic and High only, and only near the camera", () => {
    expect([QUALITY.low.light, QUALITY.balanced.light, QUALITY.auto.light, QUALITY.high.light]).toEqual([false, false, true, true]);
    expect(SHADE.radius).toBeLessThan(2);
    expect(SHADE.fade[1]).toBeLessThan(QUALITY.auto.ahead);
    expect(GRADE.contrast).toBeLessThan(1.2);
    expect(Math.abs(GRADE.saturation - 1)).toBeLessThan(0.1);
  });

  it("supersamples Automatic and High within a pixel budget and keeps Low below native", () => {
    const hd = 1920 * 1080;
    expect(sharpest(QUALITY.low, 1, hd)).toBe(0.75);
    expect(sharpest(QUALITY.low, 2, hd)).toBe(0.75);
    expect(sharpest(QUALITY.balanced, 1, hd)).toBe(1);
    expect(sharpest(QUALITY.balanced, 2, 1440 * 900)).toBeGreaterThan(1.5);
    expect(sharpest(QUALITY.auto, 1, hd)).toBe(1.5);
    expect(sharpest(QUALITY.high, 1, hd)).toBe(2);
    expect(sharpest(QUALITY.auto, 2, 2560 * 1440) ** 2 * 2560 * 1440).toBeLessThanOrEqual(QUALITY.auto.pixels + 1);
    expect(sharpest(QUALITY.auto, 1, 3840 * 2160)).toBeCloseTo(1, 2);
    expect(QUALITY.auto.shadow).toBe(4096);
  });

  it("draws the supersampled picture down to the display itself and sharpens it only mildly", () => {
    expect(canvasRatio(true, 1.5, 1)).toBe(1);
    expect(canvasRatio(true, 3, 2)).toBe(2);
    expect(canvasRatio(true, 0.65, 1)).toBe(0.65);
    expect(canvasRatio(false, 1.5, 1)).toBe(1.5);
    expect(canvasRatio(false, 0.75, 1)).toBe(0.75);
    expect(PRESENT.sharpen).toBeGreaterThan(0);
    expect(PRESENT.sharpen).toBeLessThan(0.5);
  });
});
