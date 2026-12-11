import { describe, expect, it } from "vitest";
import { garminIconState } from "../../apps/web/src/lib/garmin";

describe("garmin icon state", () => {
  it("maps upload states to icons", () => {
    expect(garminIconState("uploaded")).toBe("done");
    expect(garminIconState("duplicate")).toBe("done");
    expect(garminIconState("pending")).toBe("waiting");
    expect(garminIconState("uploading")).toBe("waiting");
    expect(garminIconState("failed")).toBe("failed");
    expect(garminIconState("invalid")).toBe("failed");
  });

  it("shows nothing when never queued", () => {
    expect(garminIconState(null)).toBeNull();
    expect(garminIconState(undefined)).toBeNull();
    expect(garminIconState("unknown")).toBeNull();
  });
});
