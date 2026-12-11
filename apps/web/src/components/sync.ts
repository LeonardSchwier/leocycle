const SYNC_NAMES: Record<string, string> = {
  pending: "Ausstehend",
  uploading: "Wird hochgeladen",
  uploaded: "Hochgeladen",
  duplicate: "Schon bei Garmin vorhanden",
  failed: "Fehlgeschlagen, wird erneut versucht",
  invalid: "Von Garmin abgelehnt oder Datei fehlt",
};

export const syncName = (status: string | null) => (status === null ? "Noch nicht hochgeladen" : (SYNC_NAMES[status] ?? status));
