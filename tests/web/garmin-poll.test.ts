import { describe, expect, it } from "vitest";
import { uploadPollMilliseconds, uploadStillRunning } from "../../apps/web/src/lib/garmin";

describe("garmin upload polling", () => {
  it("keeps refreshing while the upload is queued or running", () => {
    expect(uploadStillRunning("pending")).toBe(true);
    expect(uploadStillRunning("uploading")).toBe(true);
  });

  it("stops once the upload has settled", () => {
    for (const status of ["uploaded", "duplicate", "failed", "invalid", null, undefined]) expect(uploadStillRunning(status)).toBe(false);
  });

  it("polls often enough to feel live", () => {
    expect(uploadPollMilliseconds).toBeLessThanOrEqual(5000);
  });
});
