import { garminIconState } from "../lib/garmin";
import { t } from "../i18n";

const CLOUD = "M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5a4.2 4.2 0 0 1-.5 8.5Z";
const MARKS = {
  done: "m9.5 13.5 2 2 3.5-4",
  waiting: "M12 16v-5m-2 2 2-2 2 2",
  failed: "M12 10.5v3m0 2.2v.1",
};

export function GarminIcon({ status }: { status: string | null | undefined }) {
  const state = garminIconState(status);
  if (!state) return null;
  const label = t.garmin.icon[state];
  return (
    <svg className={`garmin-icon ${state}`} viewBox="0 0 24 24" width="16" height="16" role="img" aria-label={label} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <title>{label}</title>
      <path d={CLOUD} />
      <path d={MARKS[state]} />
    </svg>
  );
}
