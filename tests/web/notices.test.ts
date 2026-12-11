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

  it("info and warning notices fade and go away after fifteen seconds", () => {
    live.notify("info", "Saved.");
    live.notify("warning", "Careful.");
    vi.advanceTimersByTime(14_500);
    expect(live.get().notices.map((n) => n.fading)).toEqual([undefined, undefined]);
    vi.advanceTimersByTime(200);
    expect(live.get().notices.map((n) => n.fading)).toEqual([true, true]);
    vi.advanceTimersByTime(400);
    expect(live.get().notices).toHaveLength(0);
  });

  it("errors stay until dismissed", () => {
    live.notify("error", "Broken.");
    vi.advanceTimersByTime(60_000);
    expect(live.get().notices.map((n) => n.kind)).toEqual(["error"]);
    live.dismiss(live.get().notices[0].id);
    expect(live.get().notices).toHaveLength(0);
  });
});
