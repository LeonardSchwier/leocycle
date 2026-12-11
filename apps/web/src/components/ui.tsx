import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { elapsedLabel, nearestIndex, stepIndex, tickMinutes } from "../lib/chart";
import type { DeviceStatus, Segment } from "../api/types";
import { t } from "../i18n";
import { asset, demo } from "../lib/base";

const REPOSITORY = "https://github.com/LeonardSchwier/leocycle";

export function DemoBanner({ compact = false }: { compact?: boolean }) {
  if (!demo) return null;
  return (
    <p className={compact ? "demo-banner compact" : "demo-banner"} role="note">
      {t.demo.banner}{" "}
      <a href={REPOSITORY} target="_blank" rel="noreferrer">{t.demo.repository}</a>
      {" · "}
      <a href={asset("data/LICENSE.md")} target="_blank" rel="noreferrer">{t.demo.mapLicence}</a>
    </p>
  );
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="page">
      <header className="page-head">
        <h1>{title}</h1>
        <div className="row">{actions}</div>
      </header>
      {children}
    </main>
  );
}

export function Stat({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
    </div>
  );
}

export function Dot({ state }: { state: DeviceStatus["state"] }) {
  return <span className={`dot dot-${state}`} title={t.states[state]} />;
}

export function Loading({ error }: { error?: string }) {
  if (error) return <p className="error-text">{error}</p>;
  return (
    <div className="loading" role="status">
      <svg className="loading-bike" viewBox="0 0 120 64" aria-hidden="true">
        <line className="loading-road" x1="0" x2="120" y1="61" y2="61" />
        <g className="loading-rider">
          <g className="loading-wheel" style={{ transformOrigin: "26px 44px" }}>
            <circle cx="26" cy="44" r="15" />
            <path d="M26 29v30M11 44h30M15.4 33.4l21.2 21.2M15.4 54.6l21.2-21.2" />
          </g>
          <g className="loading-wheel" style={{ transformOrigin: "94px 44px" }}>
            <circle cx="94" cy="44" r="15" />
            <path d="M94 29v30M79 44h30M83.4 33.4l21.2 21.2M83.4 54.6l21.2-21.2" />
          </g>
          <path className="loading-frame" d="M26 44L56 44L47 21L26 44M56 44L85 20L47 21M85 20L94 44M41 17h13M85 20l-2-6h7l2 5" />
          <g className="loading-crank" style={{ transformOrigin: "56px 44px" }}>
            <path d="M56 44l0 -8M56 44l0 8M52 36h8M52 52h8" />
          </g>
        </g>
      </svg>
      <span className="muted">{t.loading}</span>
    </div>
  );
}

export function ProfileLine({ values, marker, height = 48 }: { values: number[]; marker?: number; height?: number }) {
  const low = Math.min(...values);
  const span = Math.max(Math.max(...values) - low, 60);
  const point = (value: number, i: number) => `${(i / (values.length - 1)) * 1000},${100 - ((value - low) / span) * 88}`;
  const line = values.map(point).join(" ");
  return (
    <svg className="profile-line" viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ height }} role="img" aria-label={t.routes.profile}>
      <polygon points={`0,100 ${line} 1000,100`} />
      <polyline points={line} />
      {marker !== undefined && <line x1={marker * 1000} x2={marker * 1000} y1="0" y2="100" />}
    </svg>
  );
}

export function WorkoutBars({ segments, ftp, current }: { segments: Segment[]; ftp: number; current?: number }) {
  const parts = segments.map((s) => {
    const percent = (value: number | null) => (value === null ? 40 : s.target_type === "watts" ? (value / ftp) * 100 : value);
    return { weight: s.duration_seconds ?? (s.distance_meters ?? 0) / 8, from: percent(s.target_value), to: percent(s.target_value_end ?? s.target_value) };
  });
  const total = parts.reduce((sum, part) => sum + part.weight, 0) || 1;
  const top = Math.max(150, ...parts.flatMap((part) => [part.from, part.to]));
  let x = 0;
  return (
    <svg className="bars" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label={t.workouts.chart}>
      {parts.map((part, i) => {
        const width = (part.weight / total) * 1000;
        const left = x;
        x += width;
        const zone = part.from <= 55 ? 1 : part.from <= 75 ? 2 : part.from <= 90 ? 3 : part.from <= 105 ? 4 : part.from <= 120 ? 5 : 6;
        return (
          <polygon
            key={i}
            className={`zone-${zone}${current === i ? " current" : ""}`}
            points={`${left},100 ${left},${100 - (part.from / top) * 100} ${left + Math.max(width - 2, 1)},${100 - (part.to / top) * 100} ${left + Math.max(width - 2, 1)},100`}
          />
        );
      })}
      <line x1="0" x2="1000" y1={100 - (100 / top) * 100} y2={100 - (100 / top) * 100} />
    </svg>
  );
}

export function Chart({ title, unit, values, times, className }: { title: string; unit: string; values: (number | null)[]; times: number[]; className: string }) {
  const [active, setActive] = useState<number | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const plot = useMemo(() => {
    const known = values.filter((v): v is number => v !== null);
    if (known.length < 2 || times.length !== values.length) return null;
    const low = Math.min(...known);
    const high = Math.max(...known);
    const span = high - low || 1;
    const first = times[0];
    const length = times[times.length - 1] - first || 1;
    const x = (i: number) => ((times[i] - first) / length) * 100;
    const y = (value: number) => 96 - ((value - low) / span) * 92;
    const paths: string[] = [];
    let pen = "M";
    values.forEach((value, i) => {
      if (value === null) pen = "M";
      else {
        paths.push(`${pen}${x(i) * 10},${y(value)}`);
        pen = "L";
      }
    });
    const svg = (
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className={className} aria-hidden="true">
        <path d={paths.join("")} />
      </svg>
    );
    return { low, high, x, y, svg, length, ticks: tickMinutes(length) };
  }, [values, times, className]);
  if (!plot) return null;
  const last = times.length - 1;
  const step = Math.max(Math.round(times.length / 100), 1);

  function pointer(event: PointerEvent<HTMLDivElement>) {
    const box = wrapper.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    setActive(nearestIndex(times, (event.clientX - box.left) / box.width));
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    const current = active ?? 0;
    const jump = event.shiftKey ? step * 10 : step;
    if (event.key === "ArrowRight") setActive(stepIndex(current, 1, times.length, jump));
    else if (event.key === "ArrowLeft") setActive(stepIndex(current, -1, times.length, jump));
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(last);
    else return;
    event.preventDefault();
  }

  const value = active === null ? null : values[active];
  const label = active === null ? "" : `${value === null ? "–" : `${Math.round(value)} ${unit}`} · ${elapsedLabel(times[active] - times[0])}`;
  const left = active === null ? 0 : plot.x(active);
  return (
    <figure className="card chart">
      <figcaption>
        <strong>{title}</strong>
        <span className="muted">
          {Math.round(plot.low)}–{Math.round(plot.high)} {unit}
        </span>
      </figcaption>
      <div
        ref={wrapper}
        className="chart-plot"
        role="group"
        aria-label={title}
        tabIndex={0}
        onPointerMove={pointer}
        onPointerDown={pointer}
        onPointerLeave={() => setActive(null)}
        onKeyDown={key}
        onFocus={() => setActive((current) => current ?? 0)}
        onBlur={() => setActive(null)}
      >
        {plot.svg}
        {active !== null && (
          <>
            <span className="chart-guide" style={{ left: `${left}%` }} />
            {value !== null && <span className="chart-dot" style={{ left: `${left}%`, top: `${plot.y(value)}%` }} />}
            <span className={`chart-label${left > 50 ? " flip" : ""}`} style={{ left: `${left}%` }} aria-hidden="true">{label}</span>
          </>
        )}
        <span className="sr-only" aria-live="polite">{label}</span>
      </div>
      <div className="chart-axis" aria-hidden="true">
        {plot.ticks.filter((tick) => tick * 60 <= plot.length * 0.93).map((tick) => (
          <span key={tick} style={{ left: `${((tick * 60) / plot.length) * 100}%` }}>{tick}</span>
        ))}
        <span className="chart-unit">{t.activities.minutes}</span>
      </div>
    </figure>
  );
}
