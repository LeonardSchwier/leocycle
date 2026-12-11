import { describe, expect, it } from "vitest";
import { bestTime, levelFraction } from "../../apps/web/src/lib/progress";
import { de } from "../../apps/web/src/i18n/de";
import { en } from "../../apps/web/src/i18n/en";

describe("progress display", () => {
  it("shows how far the rider is towards the next level, never outside the bar", () => {
    expect(levelFraction({ level_xp: 80, level_span: 160 })).toBe(0.5);
    expect(levelFraction({ level_xp: 0, level_span: 100 })).toBe(0);
    expect(levelFraction({ level_xp: 500, level_span: 100 })).toBe(1);
    expect(levelFraction({ level_xp: 5, level_span: 0 })).toBe(0);
  });

  it("writes climb times as minutes and seconds, with hours when needed", () => {
    expect(bestTime(65.4)).toBe("1:05");
    expect(bestTime(3333.3)).toBe("55:33");
    expect(bestTime(3725)).toBe("1:02:05");
  });

  it("has the same texts in English and German", () => {
    expect(Object.keys(de.progress)).toEqual(Object.keys(en.progress));
    expect(de.progress.toNext("40", 3)).toContain("Level 3");
    expect(de.profile.gamification).not.toBe(en.profile.gamification);
  });
});
