import { useSyncExternalStore } from "react";
import { useKeys } from "../hooks/effects";
import { t } from "../i18n";
import { live } from "../lib/store";

function subscribe(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

const active = () => document.fullscreenElement === document.documentElement;

async function toggle() {
  try {
    if (active()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    live.notify("error", t.fullscreen.failed);
  }
}

export function FullscreenButton({ riding = false }: { riding?: boolean }) {
  const full = useSyncExternalStore(subscribe, active);
  const supported = document.fullscreenEnabled || full;
  useKeys((event) => {
    if (!riding || !supported || event.defaultPrevented || event.repeat || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"))) return;
    event.preventDefault();
    void toggle();
  });
  if (!supported) return null;
  const label = full ? t.fullscreen.exit : t.fullscreen.enter;
  return (
    <button type="button" className="fullscreen" onClick={toggle} aria-label={label}
      aria-keyshortcuts={riding ? "F" : undefined} title={riding ? `${label} (F)` : label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d={full ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6" : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"} />
      </svg>
      {!riding && label}
    </button>
  );
}
