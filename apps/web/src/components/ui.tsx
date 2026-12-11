import type { ReactNode } from "react";
import type { DeviceKind, DeviceStatus, Segment } from "../api/types";

export const DEVICE_NAMES: Record<DeviceKind, string> = { trainer: "Smart-Trainer", power_meter: "Powermeter", heart_rate: "Herzfrequenz" };
export const STATE_NAMES: Record<DeviceStatus["state"], string> = {
  disconnected: "Nicht verbunden", connecting: "Verbindet …", connected: "Verbunden", lost: "Verbindung verloren",
};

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
  return <span className={`dot dot-${state}`} title={STATE_NAMES[state]} />;
}

export function Loading({ error }: { error?: string }) {
  return <p className={error ? "error-text" : "muted"}>{error ?? "Lädt …"}</p>;
}

export function ProfileLine({ values, marker, height = 48 }: { values: number[]; marker?: number; height?: number }) {
  const low = Math.min(...values);
  const span = Math.max(Math.max(...values) - low, 60);
  const point = (value: number, i: number) => `${(i / (values.length - 1)) * 1000},${100 - ((value - low) / span) * 88}`;
  const line = values.map(point).join(" ");
  return (
    <svg className="profile-line" viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ height }} role="img" aria-label="Höhenprofil">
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
    <svg className="bars" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Workout-Verlauf">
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

export function Chart({ title, unit, values, className }: { title: string; unit: string; values: (number | null)[]; className: string }) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const low = Math.min(...known);
  const high = Math.max(...known);
  const span = high - low || 1;
  const paths: string[] = [];
  let pen = "M";
  values.forEach((value, i) => {
    if (value === null) pen = "M";
    else {
      paths.push(`${pen}${(i / (values.length - 1)) * 1000},${96 - ((value - low) / span) * 92}`);
      pen = "L";
    }
  });
  return (
    <figure className="card chart">
      <figcaption>
        <strong>{title}</strong>
        <span className="muted">
          {Math.round(low)}–{Math.round(high)} {unit}
        </span>
      </figcaption>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className={className} role="img" aria-label={title}>
        <path d={paths.join("")} />
      </svg>
    </figure>
  );
}
