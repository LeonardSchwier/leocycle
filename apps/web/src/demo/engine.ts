export const GRAVITY = 9.80665;
export const AIR_DENSITY = 1.225;
const LOW_SPEED_FLOOR = 1.0;
const MAX_DRIVE_FRACTION_OF_WEIGHT = 0.5;
const MAX_STEP_SECONDS = 0.05;

export const ROLLING_PROFILES = { asphalt: 0.004, rough_asphalt: 0.006, gravel: 0.008 };
export const AERO_PROFILES = { drops: 0.3, hoods: 0.35, upright: 0.4 };

export interface RiderParams {
  riderWeightKg: number;
  bikeWeightKg: number;
  crr: number;
  cda: number;
  maxSpeedMs: number;
}

export const mass = (params: RiderParams): number => params.riderWeightKg + params.bikeWeightKg;

export function resistingForce(speed: number, gradePercent: number, params: RiderParams): number {
  const theta = Math.atan(gradePercent / 100);
  const weight = mass(params) * GRAVITY;
  const rolling = params.crr * weight * Math.cos(theta);
  const aero = 0.5 * AIR_DENSITY * params.cda * speed * speed;
  const gravity = weight * Math.sin(theta);
  return rolling + aero + gravity;
}

export function stepSpeed(speed: number, powerW: number, gradePercent: number, params: RiderParams, dt: number): number {
  const power = !Number.isFinite(powerW) || powerW < 0 ? 0 : powerW;
  let current = Math.min(Math.max(speed, 0), params.maxSpeedMs);
  let remaining = Math.max(dt, 0);
  while (remaining > 1e-9) {
    const h = Math.min(remaining, MAX_STEP_SECONDS);
    const drive = Math.min(power / Math.max(current, LOW_SPEED_FLOOR), MAX_DRIVE_FRACTION_OF_WEIGHT * mass(params) * GRAVITY);
    const acceleration = (drive - resistingForce(current, gradePercent, params)) / mass(params);
    current = Math.min(Math.max(current + acceleration * h, 0), params.maxSpeedMs);
    remaining -= h;
  }
  return current;
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

const roundHalfEven = (value: number): number => {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff < 0.5) return floor;
  if (diff > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
};

export class ErgController {
  static INTERVAL = 2.0;
  static KP = 0.3;
  static KI = 0.08;
  static DEADBAND_W = 3.0;
  static CORRECTION_LIMIT = 0.25;
  static MIN_ENGAGED_FRACTION = 0.4;

  private integral = 0;
  private at = -Infinity;
  private target: number | null = null;
  private sent: number | null = null;

  constructor(private readonly minimumW = 30, private readonly maximumW = 1000) {}

  reset(): void {
    this.integral = 0;
    this.at = -Infinity;
    this.target = null;
    this.sent = null;
  }

  update(targetW: number, measuredW: number | null, now: number): number | null {
    const changed = this.target === null || Math.abs(targetW - this.target) >= 1;
    if (!changed && now - this.at < ErgController.INTERVAL) return null;
    const elapsed = !Number.isFinite(this.at) ? ErgController.INTERVAL : Math.min(now - this.at, 2 * ErgController.INTERVAL);
    this.target = targetW;
    this.at = now;
    if (measuredW === null) {
      this.integral = 0;
      return this.emit(targetW);
    }
    const error = targetW - measuredW;
    const limit = ErgController.CORRECTION_LIMIT * targetW;
    const pedalling = measuredW >= ErgController.MIN_ENGAGED_FRACTION * targetW;
    if (pedalling && !changed && Math.abs(error) > ErgController.DEADBAND_W) {
      this.integral = clamp(this.integral + ErgController.KI * error * elapsed, -limit, limit);
    }
    const proportional = pedalling && !changed ? ErgController.KP * error : 0;
    const correction = clamp(proportional + this.integral, -limit, limit);
    return this.emit(targetW + correction);
  }

  private emit(watts: number): number | null {
    const value = roundHalfEven(clamp(watts, this.minimumW, this.maximumW));
    if (this.sent !== null && Math.abs(value - this.sent) < 2) return null;
    this.sent = value;
    return value;
  }
}

export class GradeController {
  static MIN_GRADE = -10.0;
  static MAX_GRADE = 20.0;
  static SMOOTHING_SECONDS = 2.0;
  static MIN_INTERVAL = 1.0;
  static DEADBAND = 0.2;

  private smoothed: number | null = null;
  private smoothedAt = 0;
  private sent: number | null = null;
  private sentAt = -Infinity;

  reset(): void {
    this.smoothed = null;
    this.smoothedAt = 0;
    this.sent = null;
    this.sentAt = -Infinity;
  }

  update(grade: number, now: number): number | null {
    const target = clamp(grade, GradeController.MIN_GRADE, GradeController.MAX_GRADE);
    if (this.smoothed === null) this.smoothed = target;
    else {
      const alpha = 1 - Math.exp(-Math.max(now - this.smoothedAt, 0) / GradeController.SMOOTHING_SECONDS);
      this.smoothed += alpha * (target - this.smoothed);
    }
    this.smoothedAt = now;
    if (now - this.sentAt < GradeController.MIN_INTERVAL) return null;
    const value = Math.round(this.smoothed * 10) / 10;
    if (this.sent !== null && Math.abs(value - this.sent) < GradeController.DEADBAND) return null;
    this.sent = value;
    this.sentAt = now;
    return value;
  }
}

const POWER_ZONES: [number, string][] = [[55, "Z1"], [75, "Z2"], [90, "Z3"], [105, "Z4"], [120, "Z5"], [150, "Z6"]];
const HEART_ZONES: [number, string][] = [[60, "HR1"], [70, "HR2"], [80, "HR3"], [90, "HR4"]];

export function powerZone(power: number | null, ftp: number | null): string | null {
  if (power === null || ftp === null || ftp <= 0) return null;
  const percent = (power / ftp) * 100;
  return POWER_ZONES.find(([upper]) => percent <= upper)?.[1] ?? "Z7";
}

export function heartZone(bpm: number | null, maxHr: number | null): string | null {
  if (bpm === null || !maxHr) return null;
  const percent = (bpm / maxHr) * 100;
  return HEART_ZONES.find(([upper]) => percent < upper)?.[1] ?? "HR5";
}

export class RollingAverage {
  private samples: [number, number][] = [];

  constructor(private readonly seconds: number) {}

  add(now: number, value: number | null): void {
    if (value !== null) this.samples.push([now, value]);
    while (this.samples.length && now - this.samples[0][0] >= this.seconds) this.samples.shift();
  }

  get value(): number | null {
    if (!this.samples.length) return null;
    return this.samples.reduce((sum, [, v]) => sum + v, 0) / this.samples.length;
  }
}

export class Totals {
  count = 0;
  total = 0;
  maximum: number | null = null;

  add(value: number | null): void {
    if (value === null) return;
    this.count += 1;
    this.total += value;
    this.maximum = this.maximum === null ? value : Math.max(this.maximum, value);
  }

  get average(): number | null {
    return this.count ? this.total / this.count : null;
  }
}

export class NormalizedPower {
  private static WINDOW = 30;
  private window: number[] = [];
  private fourthSum = 0;
  private count = 0;

  addSecond(watts: number | null): void {
    if (watts === null) return;
    this.window.push(watts);
    if (this.window.length > NormalizedPower.WINDOW) this.window.shift();
    if (this.window.length === NormalizedPower.WINDOW) {
      this.fourthSum += (this.window.reduce((sum, v) => sum + v, 0) / NormalizedPower.WINDOW) ** 4;
      this.count += 1;
    }
  }

  get value(): number | null {
    return this.count ? (this.fourthSum / this.count) ** 0.25 : null;
  }
}

export class SimulatedRider {
  basePower = 180;
  grade = 0;
  targetPower: number | null = null;
  heartRate = 95;

  constructor(private readonly noise: () => number) {}

  power(now: number): number {
    const wanted = this.targetPower ?? this.basePower + 6 * Math.max(this.grade, -5);
    const wobble = 8 * Math.sin(now / 3) + (this.noise() * 10 - 5);
    return this.basePower > 0 ? Math.max(wanted + wobble, 0) : 0;
  }
}

export function seededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
