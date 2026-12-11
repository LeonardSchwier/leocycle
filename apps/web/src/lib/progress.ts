import type { Progress } from "../api/types";

export function levelFraction(progress: Pick<Progress, "level_xp" | "level_span">): number {
  return progress.level_span > 0 ? Math.min(Math.max(progress.level_xp / progress.level_span, 0), 1) : 0;
}

export function bestTime(seconds: number): string {
  const total = Math.round(seconds);
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(total % 60)}` : `${minutes}:${two(total % 60)}`;
}
