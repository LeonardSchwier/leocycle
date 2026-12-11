import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { live } from "../../apps/web/src/lib/store";

describe("notices", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    live.set({ notices: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("info notices go away by themselves after five seconds", () => {
    live.notify("info", "Saved.");
    vi.advanceTimersByTime(4900);
    expect(live.get().notices).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(live.get().notices).toHaveLength(0);
  });

  it("errors and warnings stay until dismissed", () => {
    live.notify("error", "Broken.");
    live.notify("warning", "Careful.");
    vi.advanceTimersByTime(60_000);
    expect(live.get().notices.map((n) => n.kind)).toEqual(["error", "warning"]);
    live.dismiss(live.get().notices[0].id);
    expect(live.get().notices).toHaveLength(1);
  });
});
