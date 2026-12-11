import type { RouteDetail } from "../api/types";

export interface Climb {
  start: number;
  end: number;
  rise: number;
}

export type ClimbView =
  | { state: "on"; remaining: number; rise: number; gradient: number; done: number }
  | { state: "ahead"; until: number; length: number; rise: number; gradient: number };

const STEEP = 0.025;
const DIP_METRES = 150;
const SHORTEST = 400;
const LOWEST_RISE = 25;
const LOOK_AHEAD = 2000;

type Shape = Pick<RouteDetail, "x" | "y" | "z" | "spacing_m" | "length_m" | "kind">;

export function fitDistance(route: Pick<RouteDetail, "length_m" | "kind">, distance: number): number {
  if (route.kind === "one_way") return Math.min(Math.max(distance, 0), route.length_m);
  return ((distance % route.length_m) + route.length_m) % route.length_m;
}

export function indexes(route: Pick<RouteDetail, "length_m" | "kind" | "spacing_m">, count: number, distance: number): [number, number, number] {
  const position = fitDistance(route, distance) / route.spacing_m;
  const index = route.kind === "one_way" ? Math.min(Math.floor(position), count - 1) : Math.floor(position) % count;
  const next = route.kind === "one_way" ? Math.min(index + 1, count - 1) : (index + 1) % count;
  return [index, next, position - Math.floor(position)];
}

export function elevation(route: Shape, distance: number): number {
  const { y } = route;
  const [index, next, share] = indexes(route, y.length, distance);
  return y[index] + (y[next] - y[index]) * share;
}

export function findClimbs(route: Shape): Climb[] {
  const { y, spacing_m } = route;
  const reach = Math.max(Math.round(50 / spacing_m), 1);
  const steep = y.map((_, i) => {
    const before = y[Math.max(i - reach, 0)];
    const after = y[Math.min(i + reach, y.length - 1)];
    return (after - before) / ((Math.min(i + reach, y.length - 1) - Math.max(i - reach, 0)) * spacing_m || 1) >= STEEP;
  });
  const climbs: Climb[] = [];
  let start = -1;
  let last = -1;
  const close = () => {
    if (start < 0) return;
    const rise = y[last] - y[start];
    if ((last - start) * spacing_m >= SHORTEST && rise >= LOWEST_RISE) climbs.push({ start: start * spacing_m, end: last * spacing_m, rise });
    start = -1;
  };
  steep.forEach((up, i) => {
    if (up) {
      if (start < 0) start = i;
      last = i;
    } else if (start >= 0 && (i - last) * spacing_m > DIP_METRES) close();
  });
  close();
  return climbs;
}

export function climbView(route: Shape, climbs: Climb[], position: number): ClimbView | null {
  const here = fitDistance(route, position);
  const oneWay = route.kind === "one_way";
  const current = climbs.find((climb) => climb.start <= here && here < climb.end);
  if (current) {
    const remaining = current.end - here;
    const rise = Math.max(elevation(route, current.end) - elevation(route, here), 0);
    return { state: "on", remaining, rise, gradient: (rise / remaining) * 100, done: (here - current.start) / (current.end - current.start) };
  }
  const ahead = climbs
    .map((climb) => ({ climb, until: oneWay ? climb.start - here : (climb.start - here + route.length_m) % route.length_m }))
    .filter(({ until }) => until >= 0 && until <= LOOK_AHEAD)
    .sort((a, b) => a.until - b.until)[0];
  if (!ahead) return null;
  const length = ahead.climb.end - ahead.climb.start;
  return { state: "ahead", until: ahead.until, length, rise: ahead.climb.rise, gradient: (ahead.climb.rise / length) * 100 };
}

export function profileAhead(route: Shape, position: number, behind = 200, ahead = 3000, step = 25): { distance: number; height: number }[] {
  const points: { distance: number; height: number }[] = [];
  for (let d = -behind; d <= ahead; d += step) {
    if (route.kind === "one_way" && (position + d < 0 || position + d > route.length_m)) continue;
    points.push({ distance: d, height: elevation(route, position + d) });
  }
  return points;
}

export function gradeBand(gradient: number): 0 | 1 | 2 | 3 | 4 {
  if (gradient < 0) return 0;
  if (gradient < 3) return 1;
  if (gradient < 6) return 2;
  if (gradient < 9) return 3;
  return 4;
}
