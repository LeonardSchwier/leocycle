import { describe, expect, it } from "vitest";
import { chooseQuality, dropFinish, nextDetail } from "../../apps/web/src/world/detail";
import { BLOOM, GRADE } from "../../apps/web/src/world/post";
import { QUALITY } from "../../apps/web/src/world/world";

describe("graphics quality", () => {
  it("offers automatic quality with sharper shadows and more scenery that holds 30 fps", () => {
    expect(QUALITY.auto.post).toBe(false);
    expect(QUALITY.auto.density).toBeGreaterThan(QUALITY.balanced.density);
    expect(QUALITY.auto.fps).toBe(QUALITY.balanced.fps);
    expect(QUALITY.auto.shadow).toBeGreaterThan(QUALITY.balanced.shadow);
    expect([QUALITY.low.post, QUALITY.balanced.post, QUALITY.high.post]).toEqual([false, false, true]);
  });

  it("uses low graphics when automatic quality finds software rendering", () => {
    expect(chooseQuality("auto", "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)")).toBe("low");
    expect(chooseQuality("auto", "llvmpipe (LLVM 19.1.0, 256 bits)")).toBe("low");
    expect(chooseQuality("auto", "ANGLE (Intel, Mesa Intel(R) Graphics (RPL-U), OpenGL ES 3.2)")).toBe("auto");
    expect(chooseQuality("high", "llvmpipe")).toBe("high");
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
    expect(GRADE.uniforms.warmth.value).toBeLessThan(0.05);
  });
});
