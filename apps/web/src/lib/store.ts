import type { DeviceStatuses, Telemetry } from "../api/types";
import { after } from "./scheduler";

const NOTICE_SECONDS = 15;
const FADE_SECONDS = 0.4;

export interface Notice {
  id: number;
  kind: "warning" | "error" | "info";
  message: string;
  fading?: boolean;
}

export interface LiveState {
  online: boolean;
  telemetry: Telemetry | null;
  receivedAt: number;
  devices: DeviceStatuses | null;
  notices: Notice[];
}

let state: LiveState = { online: false, telemetry: null, receivedAt: 0, devices: null, notices: [] };
let nextNotice = 1;
const listeners = new Set<() => void>();

export const live = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  set(change: Partial<LiveState>) {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  },
  notify(kind: Notice["kind"], message: string) {
    const others = state.notices.filter((notice) => notice.message !== message);
    const id = nextNotice++;
    live.set({ notices: [...others, { id, kind, message }].slice(-4) });
    if (kind !== "error") {
      after((NOTICE_SECONDS - FADE_SECONDS) * 1000, () => live.fade(id));
      after(NOTICE_SECONDS * 1000, () => live.dismiss(id));
    }
  },
  fade(id: number) {
    live.set({ notices: state.notices.map((notice) => (notice.id === id ? { ...notice, fading: true } : notice)) });
  },
  dismiss(id: number) {
    live.set({ notices: state.notices.filter((notice) => notice.id !== id) });
  },
};

export function report(error: unknown): void {
  live.notify("error", error instanceof Error ? error.message : String(error));
}
