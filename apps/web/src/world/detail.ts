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

export function canvasRatio(post: boolean, ratio: number, device: number): number {
  return post ? Math.min(ratio, Math.max(device, 1)) : ratio;
}

export function dropFinish(fps: number, target: number, active: boolean): boolean {
  return active && fps < target - 4;
}

export function softwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software/i.test(name);
}

export interface HardwareHints {
  deviceMemory?: number;
  hardwareConcurrency?: number;
}

// Browser memory hints may be absent or capped at 8 even on a workstation.
// Identify integrated Intel graphics directly, including Mesa on the Framework.
export function limitedHardware(name: string, hints: HardwareHints = navigator): boolean {
  const { deviceMemory, hardwareConcurrency } = hints;
  if (softwareRenderer(name) || (deviceMemory !== undefined && deviceMemory < 8)) return true;
  if (/intel/i.test(name) && !/\barc\b|nvidia|radeon/i.test(name)) return true;
  if (/nvidia|geforce|apple m|\barc\b|radeon rx/i.test(name)) return false;
  return (deviceMemory ?? 8) <= 8 && (hardwareConcurrency ?? 1) <= 12;
}

let probed: string | null = null;

export function rendererName(): string {
  if (probed !== null) return probed;
  const gl = document.createElement("canvas").getContext("webgl2");
  const named = gl?.getExtension("WEBGL_debug_renderer_info");
  probed = gl && named ? String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) : "";
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return probed;
}

export function release(renderer: { dispose: () => void; forceContextLoss: () => void; domElement: HTMLCanvasElement }, software: boolean) {
  renderer.dispose();
  if (!software) renderer.forceContextLoss();
  renderer.domElement.remove();
}
