export interface Detail {
  ratio: number;
  step: number;
}

export const RATIO_FLOOR = 0.5;
export const MAX_STEP = 2;

export function nextDetail(fps: number, target: number, ceiling: number, current: Detail): Detail {
  if (fps < target - 4) {
    if (current.ratio > RATIO_FLOOR) return { ...current, ratio: Math.max(current.ratio - 0.15, RATIO_FLOOR) };
    return { ...current, step: Math.min(current.step + 1, MAX_STEP) };
  }
  if (fps > target + 12) return { ...current, ratio: Math.min(current.ratio + 0.1, ceiling) };
  return current;
}

export function dropFinish(fps: number, target: number, active: boolean): boolean {
  return active && fps < target - 4;
}

export type QualityName = "auto" | "low" | "balanced" | "high";

export function chooseQuality(wanted: QualityName, gpu: string): QualityName {
  if (wanted !== "auto") return wanted;
  return /swiftshader|llvmpipe|softpipe|software/i.test(gpu) ? "low" : "auto";
}
