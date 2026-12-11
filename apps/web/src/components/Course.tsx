import { useMemo } from "react";
import type { RouteDetail } from "../api/types";
import { distance, distanceUnit, number } from "../lib/format";
import { climbView, findClimbs, gradeBand, profileAhead } from "../lib/course";
import { t } from "../i18n";

const RADIUS = 650;
const BEHIND = 200;
const AHEAD = 3000;
const STEP = 25;

function point(route: RouteDetail, at: number): [number, number] {
  const { x, z, spacing_m, length_m } = route;
  const position = (((at % length_m) + length_m) % length_m) / spacing_m;
  const index = Math.floor(position) % x.length;
  const next = (index + 1) % x.length;
  const share = position - Math.floor(position);
  return [x[index] + (x[next] - x[index]) * share, z[index] + (z[next] - z[index]) * share];
}

function line(route: RouteDetail, from: number, to: number): string {
  const points: string[] = [];
  for (let at = from; at <= to; at += route.spacing_m) {
    const [x, z] = point(route, at);
    points.push(`${x.toFixed(1)},${z.toFixed(1)}`);
  }
  return points.join(" ");
}

function MiniMap({ route, position, climbs }: { route: RouteDetail; position: number; climbs: { start: number; end: number }[] }) {
  const whole = useMemo(() => line(route, 0, route.length_m), [route]);
  const hills = useMemo(() => climbs.map((climb) => line(route, climb.start, climb.end)), [route, climbs]);
  const [px, pz] = point(route, position);
  const [ax, az] = point(route, position - 12);
  const [bx, bz] = point(route, position + 12);
  const heading = (Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI;
  const north = (-heading * Math.PI) / 180;
  return (
    <svg className="minimap" viewBox={`${-RADIUS} ${-RADIUS} ${RADIUS * 2} ${RADIUS * 2}`} role="img" aria-label={t.course.map}>
      <defs>
        <clipPath id="minimap-round">
          <circle r={RADIUS} />
        </clipPath>
      </defs>
      <circle className="minimap-disc" r={RADIUS} />
      <g clipPath="url(#minimap-round)">
        <g transform={`rotate(${-heading}) translate(${-px} ${-pz})`}>
          <polyline className="minimap-casing" points={whole} />
          <polyline className="minimap-road" points={whole} />
          {hills.map((hill, i) => (
            <polyline key={i} className="minimap-climb" points={hill} />
          ))}
        </g>
      </g>
      <circle className="minimap-ring" r={RADIUS - 6} />
      <text className="minimap-north" x={Math.sin(north) * (RADIUS - 70)} y={-Math.cos(north) * (RADIUS - 70)} dominantBaseline="central" textAnchor="middle">
        {t.course.north}
      </text>
      <path className="minimap-rider" d="M0 -46 L32 36 L0 18 L-32 36 Z" />
    </svg>
  );
}

function Ahead({ route, position }: { route: RouteDetail; position: number }) {
  const points = profileAhead(route, position, BEHIND, AHEAD, STEP);
  const heights = points.map((p) => p.height);
  const low = Math.min(...heights);
  const span = Math.max(Math.max(...heights) - low, 40);
  const width = 220;
  const height = 64;
  const x = (d: number) => ((d + BEHIND) / (BEHIND + AHEAD)) * width;
  const y = (h: number) => height - 4 - ((h - low) / span) * (height - 12);
  return (
    <svg className="ahead" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={t.course.ahead}>
      {points.slice(1).map((p, i) => {
        const before = points[i];
        const [a, b] = [points[Math.max(i - 2, 0)], points[Math.min(i + 3, points.length - 1)]];
        const band = gradeBand(((b.height - a.height) / (b.distance - a.distance)) * 100);
        return <polygon key={p.distance} className={`ahead-band band-${band}`} points={`${x(before.distance)},${height} ${x(before.distance)},${y(before.height)} ${x(p.distance)},${y(p.height)} ${x(p.distance)},${height}`} />;
      })}
      <polyline className="ahead-line" points={points.map((p) => `${x(p.distance)},${y(p.height)}`).join(" ")} />
      <line className="ahead-here" x1={x(0)} x2={x(0)} y1="0" y2={height} />
    </svg>
  );
}

function ClimbCard({ route, position, climbs }: { route: RouteDetail; position: number; climbs: ReturnType<typeof findClimbs> }) {
  const view = climbView(route, climbs, position);
  if (!view) return null;
  if (view.state === "on")
    return (
      <div className="climb-card on">
        <span className="climb-title">{t.course.toTop(`${distance(view.remaining, 1)} ${distanceUnit()}`)}</span>
        <span className="climb-figures">
          <strong>{number(view.gradient, 1)} %</strong> · {t.course.toGo(number(view.rise))}
        </span>
        <span className="climb-bar">
          <span style={{ width: `${Math.min(view.done, 1) * 100}%` }} />
        </span>
      </div>
    );
  return (
    <div className="climb-card">
      <span className="climb-title">{t.course.climbIn(`${distance(view.until, 1)} ${distanceUnit()}`)}</span>
      <span className="climb-figures">
        {distance(view.length, 1)} {distanceUnit()} · <strong>{number(view.gradient, 1)} %</strong> · +{number(view.rise)} m
      </span>
    </div>
  );
}

export function Course({ route, position }: { route: RouteDetail; position: number }) {
  const climbs = useMemo(() => findClimbs(route), [route]);
  return (
    <aside className="course">
      <MiniMap route={route} position={position} climbs={climbs} />
      <Ahead route={route} position={position} />
      <ClimbCard route={route} position={position} climbs={climbs} />
    </aside>
  );
}
