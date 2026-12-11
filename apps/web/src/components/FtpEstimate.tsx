import { useState } from "react";
import { api } from "../api/client";
import type { Activity, FtpChange, Profile } from "../api/types";
import { useResource } from "../hooks/effects";
import { date } from "../lib/format";
import { ftpOffer, historySource } from "../lib/ftp";
import { router } from "../lib/router";
import { live, report } from "../lib/store";
import { t } from "../i18n";

export function FtpEstimateCard({ activity, ftp, onAccepted }: { activity: Activity; ftp: number | null; onAccepted: () => void }) {
  const [before, setBefore] = useState<number | null | undefined>(undefined);
  const offer = ftpOffer(activity.ftp_estimate, ftp);
  if (offer.kind === "none") return null;
  if (offer.kind === "unavailable")
    return (
      <section className="card">
        <h2>{t.ftp.reasonsTitle}</h2>
        <p className="muted">{t.ftp.reasons[offer.reason]}</p>
      </section>
    );

  async function accept() {
    try {
      const result = await api<{ profile: Profile; previous_ftp_watts: number | null }>(`/api/activities/${activity.id}/ftp-estimate/accept`, "POST");
      setBefore(result.previous_ftp_watts);
      live.notify("info", t.ftp.set(result.profile.ftp_watts ?? 0));
      onAccepted();
    } catch (problem) {
      report(problem);
    }
  }

  const shown = before === undefined ? offer.current : before;
  return (
    <section className="card ftp-estimate">
      <h2>{t.ftp.heading(offer.watts, t.ftp.rules[offer.test], offer.basis)}</h2>
      <p className="muted">
        {offer.kind === "in_use" ? t.ftp.inUse : shown === null ? t.ftp.noCurrent : t.ftp.current(shown)}
        {before !== undefined && before !== null && ` · ${t.ftp.before(before)}`}
      </p>
      {offer.kind === "offer" && (
        <button className="primary" onClick={accept}>
          {t.ftp.use}
        </button>
      )}
    </section>
  );
}

function sourceText(change: FtpChange): string {
  const source = historySource(change);
  return source === "manual" ? t.ftp.manual : source === "deleted" ? t.ftp.deletedRide : t.ftp.fromRide;
}

export function FtpHistory({ profile }: { profile: Profile }) {
  const { data } = useResource(`ftp-history:${profile.ftp_watts}:${profile.updated_at}`, () => api<{ ftp_history: FtpChange[] }>("/api/profile"));
  if (!data) return null;
  return (
    <div className="ftp-history">
      <h3>{t.ftp.historyTitle}</h3>
      {!data.ftp_history.length && <p className="muted">{t.ftp.historyEmpty}</p>}
      <ul>
        {data.ftp_history.map((change) => (
          <li key={change.changed_at}>
            {date(new Date(change.changed_at).getTime() / 1000)} · <strong>{t.ftp.change(change.ftp_watts, change.previous_watts)}</strong> ·{" "}
            {change.activity_id ? (
              <a href={`/activities/${change.activity_id}`} onClick={(event) => (event.preventDefault(), router.go(`/activities/${change.activity_id}`))}>
                {sourceText(change)}
              </a>
            ) : (
              sourceText(change)
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
