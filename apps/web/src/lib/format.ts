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

export const km = (meters: number | null | undefined, digits = 1) => number(meters === null || meters === undefined ? meters : meters / 1000, digits);

export const date = (timestamp: number) =>
  new Date(timestamp * 1000).toLocaleString(t.locale, { dateStyle: "medium", timeStyle: "short" });

export function parseDuration(text: string): number | null {
  const match = /^(\d+)(?::([0-5]?\d))?$/.exec(text.trim());
  if (!match) return null;
  return match[2] === undefined ? Number(match[1]) * 60 : Number(match[1]) * 60 + Number(match[2]);
}
