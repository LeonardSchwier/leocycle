export function elapsedLabel(seconds: number): string {
  const total = Math.max(Math.floor(seconds), 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const rest = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 240];

export function tickMinutes(durationSeconds: number): number[] {
  const minutes = Math.max(durationSeconds, 0) / 60;
  const step = STEPS.find((candidate) => minutes / candidate <= 7) ?? STEPS[STEPS.length - 1];
  const ticks: number[] = [];
  for (let tick = 0; tick <= minutes; tick += step) ticks.push(tick);
  return ticks;
}

export function nearestIndex(times: readonly number[], fraction: number): number {
  if (times.length === 0) return -1;
  const first = times[0];
  const last = times[times.length - 1];
  const target = first + Math.min(Math.max(fraction, 0), 1) * (last - first);
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] < target) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && target - times[low - 1] <= times[low] - target) return low - 1;
  return low;
}

export function stepIndex(current: number, direction: number, count: number, step: number): number {
  return Math.min(Math.max(current + direction * step, 0), count - 1);
}
