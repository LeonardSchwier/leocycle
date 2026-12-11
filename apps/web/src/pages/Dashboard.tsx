import { api } from "../api/client";
import type { Activity, Dashboard as Data } from "../api/types";
import { DEVICE_NAMES, Dot, Loading, Page, STATE_NAMES, Stat } from "../components/ui";
import { useLive, useResource } from "../hooks/effects";
import { clock, date, km, number } from "../lib/format";
import { router } from "../lib/router";

export function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <tr onClick={() => router.go(`/activities/${activity.id}`)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && router.go(`/activities/${activity.id}`)}>
      <td>
        {activity.name}
        {activity.status === "incomplete" && <span className="badge warn">Unvollständig</span>}
        {activity.status === "interrupted" && <span className="badge warn">Unterbrochen</span>}
      </td>
      <td>{date(activity.started_at)}</td>
      <td className="num">{clock(activity.duration_seconds)}</td>
      <td className="num">{km(activity.distance_meters)} km</td>
      <td className="num">{number(activity.average_power)} W</td>
    </tr>
  );
}

export function Dashboard() {
  const { data, error } = useResource("dashboard", () => api<Data>("/api/dashboard"));
  const { devices } = useLive();
  if (!data) return <Page title="Dashboard"><Loading error={error} /></Page>;
  return (
    <Page title="Dashboard" actions={<button className="primary" onClick={() => router.go("/free-ride")}>Losfahren</button>}>
      <section className="stats card">
        <Stat label="Aktivitäten" value={data.count} />
        <Stat label="Trainingsdauer" value={clock(data.duration_seconds)} />
        <Stat label="Distanz" value={km(data.distance_meters)} unit="km" />
        <Stat label="Ø Leistung" value={number(data.average_power)} unit="W" />
        <Stat label="Ø Herzfrequenz" value={number(data.average_heart_rate)} unit="bpm" />
      </section>
      <div className="columns">
        <section className="card grow">
          <h2>Letzte Aktivitäten</h2>
          {data.recent.length ? (
            <table>
              <tbody>{data.recent.map((a) => <ActivityRow key={a.id} activity={a} />)}</tbody>
            </table>
          ) : (
            <p className="muted">Noch keine Aktivitäten. Verbinde deine Sensoren und starte eine Fahrt.</p>
          )}
        </section>
        <div className="side">
          <section className="card">
            <h2>Sensoren</h2>
            {devices && Object.entries(devices).map(([kind, status]) => (
              <p key={kind} className="device-line">
                <Dot state={status.state} /> <strong>{DEVICE_NAMES[kind as keyof typeof DEVICE_NAMES]}</strong>
                <span className="muted">{status.name ?? STATE_NAMES[status.state]}</span>
              </p>
            ))}
            <button onClick={() => router.go("/devices")}>Geräte verwalten</button>
          </section>
          <section className="card">
            <h2>Zuletzt verwendete Workouts</h2>
            {data.recent_workouts.length ? data.recent_workouts.map((w) => <p key={w.id}>{w.name}</p>) : <p className="muted">Noch keine.</p>}
            <button onClick={() => router.go("/workouts")}>Workouts öffnen</button>
          </section>
        </div>
      </div>
    </Page>
  );
}
