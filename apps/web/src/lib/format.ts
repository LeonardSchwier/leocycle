import type { Profile } from "../api/types";
import { t } from "../i18n";

export const dash = "–";

export function number(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? dash : value.toLocaleString(t.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function clock(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return dash;
  const total = Math.max(Math.floor(seconds), 0);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(total / 3600))}:${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
}

export function short(seconds: number): string {
  const total = Math.max(Math.ceil(seconds), 0);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const KM_PER_MILE = 1.609344;
const SYSTEMS = {
  metric: { distance: "km", speed: "km/h", kilometres: 1 },
  imperial: { distance: "mi", speed: "mph", kilometres: KM_PER_MILE },
};
let system = SYSTEMS.metric;

export function setUnits(units: Profile["units"]) {
  system = SYSTEMS[units];
}

export const distanceUnit = () => system.distance;
export const speedUnit = () => system.speed;

export const distance = (meters: number | null | undefined, digits = 1) =>
  number(meters === null || meters === undefined ? meters : meters / 1000 / system.kilometres, digits);

export const speed = (kmh: number | null | undefined) => number(kmh === null || kmh === undefined ? kmh : kmh / system.kilometres, 1);

export const date = (timestamp: number) =>
  new Date(timestamp * 1000).toLocaleString(t.locale, { dateStyle: "medium", timeStyle: "short" });

export function parseDuration(text: string): number | null {
  const match = /^(\d+)(?::([0-5]?\d))?$/.exec(text.trim());
  if (!match) return null;
  return match[2] === undefined ? Number(match[1]) * 60 : Number(match[1]) * 60 + Number(match[2]);
}

const SIMULATED = { "sim:trainer": "trainer", "sim:power": "power", "sim:heart": "heart" } as const;

export function deviceName(id: string | null | undefined, name: string | null | undefined): string | null {
  const simulated = SIMULATED[(id ?? "") as keyof typeof SIMULATED];
  return simulated ? t.demo.devices[simulated] : (name ?? null);
}
