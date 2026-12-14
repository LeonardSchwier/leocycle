import type { RouteDetail, RouteSummary } from "../api/types";
import type { Geometry } from "./data";

const GRADE_WINDOW_M = 40;

export class DemoRoute {
  readonly spacing: number;
  readonly length: number;
  private readonly grades: number[];

  constructor(readonly summary: RouteSummary, readonly geometry: Geometry) {
    this.length = summary.length_m;
    const count = geometry.x.length;
    this.spacing = this.length / (this.oneWay ? count - 1 : count);
    const half = Math.max(Math.round(GRADE_WINDOW_M / 2 / this.spacing), 1);
    const y = geometry.y;
    const wrap = (i: number) => ((i % count) + count) % count;
    this.grades = y.map((_, i) => {
      if (!this.oneWay) return ((y[wrap(i + half)] - y[wrap(i - half)]) / (2 * half * this.spacing)) * 100;
      const before = Math.max(i - half, 0);
      const after = Math.min(i + half, count - 1);
      return ((y[after] - y[before]) / ((after - before) * this.spacing)) * 100;
    });
  }

  get oneWay(): boolean {
    return this.summary.kind === "one_way";
  }

  clamp(distance: number): number {
    if (this.oneWay) return Math.min(Math.max(distance, 0), this.length);
    return ((distance % this.length) + this.length) % this.length;
  }

  private lerp(values: number[], distance: number): number {
    const position = this.clamp(distance) / this.spacing;
    const i = this.oneWay ? Math.min(Math.floor(position), values.length - 1) : Math.floor(position) % values.length;
    const next = this.oneWay ? Math.min(i + 1, values.length - 1) : (i + 1) % values.length;
    return values[i] + (values[next] - values[i]) * (position - Math.floor(position));
  }

  elevationAt(distance: number): number {
    return this.lerp(this.geometry.y, distance);
  }

  gradeAt(distance: number): number {
    return this.lerp(this.grades, distance);
  }

  detail(): RouteDetail {
    return { ...this.summary, ...this.geometry };
  }
}
