import type { FtpChange, FtpEstimate, FtpReason } from "../api/types";

export type FtpOffer =
  | { kind: "none" }
  | { kind: "unavailable"; test: FtpEstimate["test"]; reason: FtpReason }
  | { kind: "offer" | "in_use"; test: FtpEstimate["test"]; watts: number; basis: number; current: number | null };

export function ftpOffer(estimate: FtpEstimate | null | undefined, current: number | null): FtpOffer {
  if (!estimate) return { kind: "none" };
  if (estimate.watts === null || estimate.basis_watts === null)
    return { kind: "unavailable", test: estimate.test, reason: estimate.reason ?? "gaps" };
  return {
    kind: current === estimate.watts ? "in_use" : "offer",
    test: estimate.test,
    watts: estimate.watts,
    basis: estimate.basis_watts,
    current,
  };
}

export type HistorySource = "manual" | "ride" | "deleted";

export function historySource(change: Pick<FtpChange, "source" | "ride_deleted">): HistorySource {
  if (change.source === "manual") return "manual";
  return change.ride_deleted ? "deleted" : "ride";
}
