export type GarminIconState = "done" | "waiting" | "failed";

export function garminIconState(status: string | null | undefined): GarminIconState | null {
  switch (status) {
    case "uploaded":
    case "duplicate":
      return "done";
    case "pending":
    case "uploading":
      return "waiting";
    case "failed":
    case "invalid":
      return "failed";
    default:
      return null;
  }
}
