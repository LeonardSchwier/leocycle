import { api, download } from "../api/client";
import type { Activity, ActivityRecord, GarminStatus } from "../api/types";
import { FtpEstimateCard } from "../components/FtpEstimate";
import { uploadButtonState, uploadPollMilliseconds, uploadStillRunning } from "../lib/garmin";
import { Chart, Loading, Page, Stat } from "../components/ui";
import { usePolling, useResource } from "../hooks/effects";
import { demo } from "../lib/base";
import { clock, date, distance, distanceUnit, number, speed, speedUnit } from "../lib/format";
import { kcalFromKj } from "../lib/energy";
import { router } from "../lib/router";
import { live, report } from "../lib/store";
import { ActivityRow } from "./Dashboard";
import { t } from "../i18n";

export function Activities() {
  const { data, error } = useResource("activities", () => api<{ activities: Activity[] }>("/api/activities"));
  return (
    <Page title={t.activities.title}>
      {!data ? (
        <Loading error={error} />
      ) : data.activities.length ? (
        <section className="card">
          <table>
            <thead>
              <tr><th>{t.activities.name}</th><th>{t.activities.date}</th><th className="num">{t.activities.duration}</th><th className="num">{t.activities.distance}</th><th className="num">{t.activities.averagePower}</th><th className="garmin-cell"><span className="sr-only">{t.garmin.icon.column}</span></th></tr>
            </thead>
            <tbody>{data.activities.map((a) => <ActivityRow key={a.id} activity={a} showGarmin />)}</tbody>
          </table>
        </section>
      ) : (
        <p className="muted">{t.activities.empty}</p>
      )}
    </Page>
  );
}

export function ActivityDetail({ id, ftp, onProfileChanged }: { id: string; ftp: number | null; onProfileChanged: () => void }) {
  const { data, error, reload } = useResource(`activity:${id}`, () => api<{ activity: Activity; records: ActivityRecord[] }>(`/api/activities/${id}`));
  const garmin = useResource("garmin", () => (demo ? Promise.resolve(null) : api<GarminStatus>("/api/garmin/status")));
  const waitingForGarmin = uploadStillRunning(data?.activity.sync_status);
  usePolling(waitingForGarmin, uploadPollMilliseconds, reload);
  if (!data) return <Page title={t.activities.one}><Loading error={error} /></Page>;
  const { activity: a, records } = data;
  const times = records.map((r) => r.elapsed);
  const showUpload = !demo && garmin.data?.connected && !a.simulated;
  const uploadState = uploadButtonState(a.sync_status);

  async function exportFit() {
    try {
      const updated = await api<Activity>(`/api/activities/${id}/export`, "POST");
      await download(`/api/activities/${id}/fit`, updated.fit_file_path?.split("/").pop() ?? "leocycle.fit");
      reload();
    } catch (problem) {
      report(problem);
    }
  }

  async function remove() {
    if (!window.confirm(t.activities.confirmDelete(a.name))) return;
    try {
      await api(`/api/activities/${id}?confirm=true`, "DELETE");
      router.go("/activities");
    } catch (problem) {
      report(problem);
    }
  }

  async function upload() {
    try {
      await api(`/api/garmin/queue/${id}`, "POST");
      live.notify("info", t.activities.queued);
      reload();
    } catch (problem) {
      report(problem);
    }
  }

  return (
    <Page
      title={a.name}
      actions={
        <>
          {demo ? <span className="muted">{t.demo.fitExport}</span> : <button className="primary" onClick={exportFit}>{t.activities.exportFit}</button>}
          {showUpload && (
            <>
              {uploadState !== "available" && <span className="muted">{uploadState === "uploaded" ? t.activities.alreadyUploaded : t.activities.uploadInProgress}</span>}
              <button onClick={upload} disabled={uploadState !== "available"}>{t.activities.toGarmin}</button>
            </>
          )}
          <button className="danger" onClick={remove}>{t.delete}</button>
        </>
      }
    >
      <p className="muted">
        {date(a.started_at)}
        {a.status === "incomplete" && <span className="badge warn">{t.badges.incomplete}</span>}
        {a.simulated && <span className="badge">{t.badges.simulated}</span>}
        {a.sync_status && <span className="badge">Garmin: {t.garmin.status[a.sync_status]}</span>}
      </p>
      <section className="stats card">
        <Stat label={t.activities.duration} value={clock(a.duration_seconds)} />
        <Stat label={t.activities.distance} value={distance(a.distance_meters, 2)} unit={distanceUnit()} />
        <Stat label={t.activities.ascent} value={number(a.elevation_gain_meters)} unit="m" />
        <Stat label={t.activities.averageSpeed} value={speed(a.average_speed === null ? null : a.average_speed * 3.6)} unit={speedUnit()} />
        <Stat label={t.activities.averagePower} value={number(a.average_power)} unit="W" />
        <Stat label={t.activities.maxPower} value={number(a.maximum_power)} unit="W" />
        <Stat label="Normalized Power" value={number(a.normalized_power)} unit="W" />
        <Stat label="Variability Index" value={number(a.variability_index, 2)} />
        <Stat label={t.activities.averageHeartRate} value={number(a.average_heart_rate)} unit="bpm" />
        <Stat label={t.activities.maxHeartRate} value={number(a.maximum_heart_rate)} unit="bpm" />
        <Stat label={t.activities.averageCadence} value={number(a.average_cadence)} unit="rpm" />
        <Stat label={t.activities.energy} value={number(kcalFromKj(a.work_kj))} unit="kcal" />
        {a.ftp_at_activity !== null && <Stat label={t.activities.ftpThen} value={a.ftp_at_activity} unit="W" />}
      </section>
      <FtpEstimateCard activity={a} ftp={ftp} onAccepted={onProfileChanged} />
      <Chart title={t.activities.power} unit="W" className="line-power" times={times} values={records.map((r) => r.power)} />
      <Chart title={t.activities.heartRate} unit="bpm" className="line-heart" times={times} values={records.map((r) => r.heart_rate)} />
      <Chart title={t.activities.elevation} unit="m" className="line-height" times={times} values={records.map((r) => r.elevation)} />
    </Page>
  );
}
