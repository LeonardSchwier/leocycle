import { describe, expect, it } from "vitest";
import { ftpOffer, historySource } from "../../apps/web/src/lib/ftp";
import { de } from "../../apps/web/src/i18n/de";
import { en } from "../../apps/web/src/i18n/en";

const estimate = { test: "ramp", watts: 259, basis_watts: 345, reason: null } as const;

describe("FTP suggestion", () => {
  it("offers a new value and shows the current one", () => {
    expect(ftpOffer(estimate, 250)).toEqual({ kind: "offer", test: "ramp", watts: 259, basis: 345, current: 250 });
    expect(ftpOffer(estimate, null)).toMatchObject({ kind: "offer", current: null });
  });

  it("says when exactly that value is already in use", () => {
    expect(ftpOffer(estimate, 259).kind).toBe("in_use");
  });

  it("explains why there is no suggestion", () => {
    expect(ftpOffer({ test: "ramp", watts: null, basis_watts: null, reason: "simulated" }, 250)).toEqual({ kind: "unavailable", test: "ramp", reason: "simulated" });
    expect(ftpOffer(null, 250)).toEqual({ kind: "none" });
    expect(ftpOffer(undefined, 250)).toEqual({ kind: "none" });
  });

  it("names where a history entry came from", () => {
    expect(historySource({ source: "manual", ride_deleted: false })).toBe("manual");
    expect(historySource({ source: "activity", ride_deleted: false })).toBe("ride");
    expect(historySource({ source: "activity", ride_deleted: true })).toBe("deleted");
  });

  it("is labelled as an estimate with its rule in both languages", () => {
    expect(en.ftp.heading(287, en.ftp.rules.ramp, 383)).toBe("Estimated FTP: 287 W (75 % of your best minute, 383 W)");
    expect(de.ftp.heading(287, de.ftp.rules.ramp, 383)).toContain("Geschätzte FTP: 287 W");
    expect(Object.keys(de.ftp.reasons)).toEqual(Object.keys(en.ftp.reasons));
  });
});
