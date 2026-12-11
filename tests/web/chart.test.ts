import { describe, expect, it } from "vitest";
import { elapsedLabel, nearestIndex, stepIndex, tickMinutes } from "../../apps/web/src/lib/chart";
import { uploadButtonState } from "../../apps/web/src/lib/garmin";

describe("elapsed label", () => {
  it("shows m:ss and h:mm:ss beyond an hour", () => {
    expect([0, 5, 65, 3599, 3600, 3725, 10800].map(elapsedLabel)).toEqual(["0:00", "0:05", "1:05", "59:59", "1:00:00", "1:02:05", "3:00:00"]);
  });
});

describe("tick minutes", () => {
  it("picks a step that gives at most eight ticks", () => {
    expect(tickMinutes(0)).toEqual([0]);
    expect(tickMinutes(5 * 60)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(tickMinutes(30 * 60)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(tickMinutes(60 * 60)).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(tickMinutes(90 * 60)).toEqual([0, 15, 30, 45, 60, 75, 90]);
    expect(tickMinutes(180 * 60)).toEqual([0, 30, 60, 90, 120, 150, 180]);
    for (const minutes of [3, 12, 47, 75, 120, 200, 600]) expect(tickMinutes(minutes * 60).length).toBeLessThanOrEqual(8);
  });
});

describe("nearest index", () => {
  const times = [0, 1, 2, 3, 4, 10];

  it("finds the record closest to the pointer position", () => {
    expect(nearestIndex(times, 0)).toBe(0);
    expect(nearestIndex(times, 1)).toBe(5);
    expect(nearestIndex(times, 0.3)).toBe(3);
    expect(nearestIndex(times, 0.5)).toBe(4);
    expect(nearestIndex(times, -2)).toBe(0);
    expect(nearestIndex(times, 7)).toBe(5);
    expect(nearestIndex([], 0.5)).toBe(-1);
  });

  it("handles 10,800 per-second points", () => {
    const long = Array.from({ length: 10800 }, (_, i) => i);
    expect(nearestIndex(long, 0.25)).toBe(2700);
  });

  it("steps and clamps keyboard movement", () => {
    expect(stepIndex(0, -1, 10, 3)).toBe(0);
    expect(stepIndex(5, 1, 10, 3)).toBe(8);
    expect(stepIndex(8, 1, 10, 3)).toBe(9);
  });
});

describe("upload button state", () => {
  it("is disabled once uploaded or while in progress and enabled to retry", () => {
    expect(uploadButtonState("uploaded")).toBe("uploaded");
    expect(uploadButtonState("duplicate")).toBe("uploaded");
    expect(uploadButtonState("pending")).toBe("busy");
    expect(uploadButtonState("uploading")).toBe("busy");
    expect(uploadButtonState("failed")).toBe("available");
    expect(uploadButtonState("invalid")).toBe("available");
    expect(uploadButtonState(null)).toBe("available");
  });
});
