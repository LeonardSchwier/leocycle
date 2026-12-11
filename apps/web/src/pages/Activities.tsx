import { api, download } from "../api/client";
import type { Activity, ActivityRecord, GarminStatus } from "../api/types";
import { syncName } from "../components/sync";
import { Chart, Loading, Page, Stat } from "../components/ui";
import { useResource } from "../hooks/effects";
import { clock, date, km, number } from "../lib/format";
import { router } from "../lib/router";
import { live, report } from "../lib/store";
import { ActivityRow } from "./Dashboard";

export function Activities() {
  const { data, error } = useResource("activities", () => api<{ activities: Activity[] }>("/api/activities"));
  return (
    <Page title="Aktivitäten">
      {!data ? (
        <Loading error={error} />
      ) : data.activities.length ? (
        <section className="card">
          <table>
            <thead>
              <tr><th>Name</th><th>Datum</th><th className="num">Dauer</th><th className="num">Distanz</th><th className="num">Ø Leistung</th></tr>
            </thead>
            <tbody>{data.activities.map((a) => <ActivityRow key={a.id} activity={a} />)}</tbody>
          </table>
        </section>
      ) : (
        <p className="muted">Noch keine Aktivitäten.</p>
      )}
    </Page>
  );
}

export function ActivityDetail({ id }: { id: string }) {
  const { data, error, reload } = useResource(`activity:${id}`, () => api<{ activity: Activity; records: ActivityRecord[] }>(`/api/activities/${id}`));
  const garmin = useResource("garmin", () => api<GarminStatus>("/api/garmin/status"));
  if (!data) return <Page title="Aktivität"><Loading error={error} /></Page>;
  const { activity: a, records } = data;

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
    if (!window.confirm(`"${a.name}" endgültig löschen? Auch die FIT-Datei wird entfernt.`)) return;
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
      live.notify("info", "An die Garmin-Warteschlange übergeben.");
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
          <button className="primary" onClick={exportFit}>FIT exportieren</button>
          {garmin.data?.connected && !a.simulated && <button onClick={upload}>Zu Garmin hochladen</button>}
          <button className="danger" onClick={remove}>Löschen</button>
        </>
      }
    >
      <p className="muted">
        {date(a.started_at)}
        {a.status === "incomplete" && <span className="badge warn">Unvollständig</span>}
        {a.simulated && <span className="badge">Simulierte Sensoren</span>}
        {a.sync_status && <span className="badge">Garmin: {syncName(a.sync_status)}</span>}
      </p>
      <section className="stats card">
        <Stat label="Dauer" value={clock(a.duration_seconds)} />
        <Stat label="Distanz" value={km(a.distance_meters, 2)} unit="km" />
        <Stat label="Höhenmeter" value={number(a.elevation_gain_meters)} unit="m" />
        <Stat label="Ø Tempo" value={number(a.average_speed === null ? null : a.average_speed * 3.6, 1)} unit="km/h" />
        <Stat label="Ø Leistung" value={number(a.average_power)} unit="W" />
        <Stat label="Max. Leistung" value={number(a.maximum_power)} unit="W" />
        <Stat label="Normalized Power" value={number(a.normalized_power)} unit="W" />
        <Stat label="Variability Index" value={number(a.variability_index, 2)} />
        <Stat label="Ø Puls" value={number(a.average_heart_rate)} unit="bpm" />
        <Stat label="Max. Puls" value={number(a.maximum_heart_rate)} unit="bpm" />
        <Stat label="Ø Kadenz" value={number(a.average_cadence)} unit="rpm" />
        <Stat label="Arbeit" value={number(a.work_kj)} unit="kJ" />
        {a.ftp_at_activity !== null && <Stat label="FTP damals" value={a.ftp_at_activity} unit="W" />}
      </section>
      <Chart title="Leistung" unit="W" className="line-power" values={records.map((r) => r.power)} />
      <Chart title="Herzfrequenz" unit="bpm" className="line-heart" values={records.map((r) => r.heart_rate)} />
      <Chart title="Höhe" unit="m" className="line-height" values={records.map((r) => r.elevation)} />
    </Page>
  );
}
