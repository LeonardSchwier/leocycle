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
    this.spacing = this.length / count;
    const half = Math.max(Math.round(GRADE_WINDOW_M / 2 / this.spacing), 1);
    const y = geometry.y;
    const wrap = (i: number) => ((i % count) + count) % count;
    this.grades = y.map((_, i) => ((y[wrap(i + half)] - y[wrap(i - half)]) / (2 * half * this.spacing)) * 100);
  }

  private lerp(values: number[], distance: number): number {
    const position = (((distance % this.length) + this.length) % this.length) / this.spacing;
    const i = Math.floor(position) % values.length;
    const fraction = position - Math.floor(position);
    return values[i] + (values[(i + 1) % values.length] - values[i]) * fraction;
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
