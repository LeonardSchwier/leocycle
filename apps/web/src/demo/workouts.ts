import type { LeafStep, Segment, Workout, WorkoutState, WorkoutStep } from "../api/types";
import { t } from "../i18n";
import { DemoError } from "./errors";

const STEP_TYPES = ["warmup", "cooldown", "steady", "interval", "recovery", "repeat"];
const TARGET_TYPES = ["watts", "ftp_percent", "none"];
const MAX_SEGMENTS = 2000;
const ASSUMED_WATTS_PER_KG = 2.0;
const MAX_SECONDS = 12 * 3600;
const LIMITS: Record<string, number> = { watts: 2000, ftp_percent: 400 };

export const assumedFtp = (weightKg: number): number => Math.round((ASSUMED_WATTS_PER_KG * weightKg) / 5) * 5;

function number(value: unknown, what: string, low: number, high: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < low || value > high)
    throw new DemoError(422, t.demo.errors.range(what, low, high, String(value)));
  return value;
}

function leaf(raw: Record<string, unknown>, position: string): Segment {
  const kind = raw.step_type;
  if (typeof kind !== "string" || !STEP_TYPES.includes(kind) || kind === "repeat")
    throw new DemoError(422, t.demo.errors.unknownStep(position, String(kind)));
  let duration = (raw.duration_seconds ?? null) as number | null;
  let distance = (raw.distance_meters ?? null) as number | null;
  if ((duration === null) === (distance === null)) throw new DemoError(422, t.demo.errors.oneOfDurationDistance(position));
  if (duration !== null) duration = number(duration, t.demo.errors.whatDuration(position), 1, MAX_SECONDS);
  else distance = number(distance, t.demo.errors.whatDistance(position), 10, 500_000);
  const targetType = (raw.target_type ?? "none") as string;
  if (!TARGET_TYPES.includes(targetType)) throw new DemoError(422, t.demo.errors.unknownTarget(position, targetType));
  let value: number | null = null;
  let end: number | null = null;
  if (targetType !== "none") {
    value = number(raw.target_value, t.demo.errors.whatPower(position), 1, LIMITS[targetType]);
    if (raw.target_value_end !== null && raw.target_value_end !== undefined)
      end = number(raw.target_value_end, t.demo.errors.whatEnd(position), 1, LIMITS[targetType]);
  }
  return {
    step_type: kind as Segment["step_type"], duration_seconds: duration, distance_meters: distance,
    target_type: targetType as Segment["target_type"], target_value: value, target_value_end: end, label: position,
  };
}

export function flatten(steps: unknown): Segment[] {
  if (!Array.isArray(steps) || !steps.length) throw new DemoError(422, t.demo.errors.noSteps);
  const segments: Segment[] = [];
  steps.forEach((raw, zero) => {
    const index = zero + 1;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new DemoError(422, t.demo.errors.stepInvalid(index));
    const step = raw as Record<string, unknown>;
    if (step.step_type === "repeat") {
      const count = Math.trunc(number(step.repeat_count, t.demo.errors.whatRepeat(index), 1, 100));
      const children = step.steps;
      if (!Array.isArray(children) || !children.length || !children.every((c) => typeof c === "object" && c !== null && !Array.isArray(c)))
        throw new DemoError(422, t.demo.errors.repeatInvalid(index));
      const inner = children.map((child, i) => leaf(child as Record<string, unknown>, `${index}.${i + 1}`));
      for (let round = 1; round <= count; round += 1) segments.push(...inner.map((s) => ({ ...s, label: `${round}/${count}` })));
    } else segments.push(leaf(step, String(index)));
    if (segments.length > MAX_SEGMENTS) throw new DemoError(422, t.demo.errors.tooManySteps);
  });
  if (segments.reduce((sum, s) => sum + (s.duration_seconds ?? 0), 0) > MAX_SECONDS) throw new DemoError(422, t.demo.errors.tooLong);
  return segments;
}

export function totalDuration(segments: Segment[]): number | null {
  if (segments.some((s) => s.duration_seconds === null)) return null;
  return segments.reduce((sum, s) => sum + (s.duration_seconds ?? 0), 0);
}

export function targetWatts(segment: LeafStep, progress: number, ftp: number): number | null {
  if (segment.target_type === "none" || segment.target_value === null) return null;
  const end = segment.target_value_end ?? segment.target_value;
  const value = segment.target_value + (end - segment.target_value) * Math.min(Math.max(progress, 0), 1);
  return segment.target_type === "watts" ? value : (value / 100) * ftp;
}

export interface StoredWorkout {
  id: string;
  name: string;
  description: string;
  source_format: Workout["source_format"];
  steps: WorkoutStep[];
}

export function present(workout: StoredWorkout): Workout {
  const segments = flatten(workout.steps);
  return { ...workout, segments, total_duration: totalDuration(segments), total_steps: segments.length };
}

export class WorkoutExecutor {
  index = 0;
  private inStepSeconds = 0;
  private inStepMeters = 0;
  private elapsed = 0;

  constructor(
    private readonly workoutId: string,
    private readonly name: string,
    private readonly segments: Segment[],
    private readonly ftp: number,
  ) {}

  get finished(): boolean {
    return this.index >= this.segments.length;
  }

  private get current(): Segment | null {
    return this.finished ? null : this.segments[this.index];
  }

  private fraction(): number {
    const segment = this.current;
    if (!segment) return 1;
    if (segment.duration_seconds) return this.inStepSeconds / segment.duration_seconds;
    return this.inStepMeters / (segment.distance_meters ?? 1);
  }

  advance(seconds: number, meters: number): void {
    if (this.finished) return;
    this.elapsed += seconds;
    this.inStepSeconds += seconds;
    this.inStepMeters += meters;
    for (let segment = this.current; segment && this.fraction() >= 1 - 1e-9; segment = this.current) {
      this.inStepSeconds = Math.max(this.inStepSeconds - (segment.duration_seconds || this.inStepSeconds), 0);
      this.inStepMeters = 0;
      this.index += 1;
    }
  }

  targetWatts(): number | null {
    const segment = this.current;
    return segment ? targetWatts(segment, this.fraction(), this.ftp) : null;
  }

  private describe(segment: Segment) {
    return { ...segment, target_watts: targetWatts(segment, 0, this.ftp) };
  }

  snapshot(): WorkoutState {
    const segment = this.current;
    const total = totalDuration(this.segments);
    const upcoming = this.index + 1 < this.segments.length ? this.segments[this.index + 1] : null;
    const progress = total ? Math.min(this.elapsed / total, 1) : (this.index + Math.min(this.fraction(), 1)) / this.segments.length;
    return {
      workout_id: this.workoutId,
      name: this.name,
      finished: this.finished,
      index: Math.min(this.index, this.segments.length - 1),
      count: this.segments.length,
      step: segment ? this.describe(segment) : null,
      next_step: upcoming ? this.describe(upcoming) : null,
      target_watts: this.targetWatts(),
      remaining_seconds: !segment || !segment.duration_seconds ? null : segment.duration_seconds - this.inStepSeconds,
      remaining_meters: !segment || !segment.distance_meters ? null : segment.distance_meters - this.inStepMeters,
      progress: this.finished ? 1 : progress,
    };
  }
}
