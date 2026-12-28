import { afterEach, expect, it, vi } from "vitest";
import { frameLoop } from "../../apps/web/src/lib/scheduler";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("limits animation steps while measuring full frame intervals for FPS", () => {
  const request = vi.fn().mockReturnValue(1);
  vi.stubGlobal("document", new EventTarget());
  vi.spyOn(performance, "now").mockReturnValue(1000);
  vi.stubGlobal("window", { requestAnimationFrame: request, cancelAnimationFrame: vi.fn() });
  const step = vi.fn();
  const stop = frameLoop(step);
  request.mock.calls[0][0](1500);
  request.mock.calls[1][0](1516);
  stop();
  expect(step.mock.calls).toEqual([[0.25, 1500, 0.5], [0.016, 1516, 0.016]]);
});

it("excludes time in a hidden tab and removes the listener when stopped", () => {
  const request = vi.fn().mockReturnValue(1);
  const tab = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", tab);
  vi.stubGlobal("window", { requestAnimationFrame: request, cancelAnimationFrame: vi.fn() });
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  const step = vi.fn();
  const stop = frameLoop(step);
  tab.hidden = true;
  tab.dispatchEvent(new Event("visibilitychange"));
  request.mock.calls[0][0](5000);
  tab.hidden = false;
  now.mockReturnValue(9000);
  tab.dispatchEvent(new Event("visibilitychange"));
  request.mock.calls[1][0](9016);
  expect(step.mock.calls).toEqual([[0.016, 9016, 0.016]]);
  stop();
  now.mockClear();
  tab.dispatchEvent(new Event("visibilitychange"));
  expect(now).not.toHaveBeenCalled();
});
