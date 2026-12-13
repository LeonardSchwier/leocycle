export type UploadButtonState = "available" | "uploaded" | "busy";

export function uploadButtonState(status: string | null | undefined): UploadButtonState {
  switch (status) {
    case "uploaded":
    case "duplicate":
      return "uploaded";
    case "pending":
    case "uploading":
      return "busy";
    default:
      return "available";
  }
}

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

export const uploadPollMilliseconds = 3000;

export const uploadStillRunning = (status: string | null | undefined): boolean => uploadButtonState(status) === "busy";
