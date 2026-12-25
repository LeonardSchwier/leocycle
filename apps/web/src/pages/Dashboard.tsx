import { api } from "../api/client";
import { GarminIcon } from "../components/GarminIcon";
import type { Activity, Dashboard as Data, DeviceKind } from "../api/types";
import { AchievementsCard, LevelCard } from "../components/Progress";
import { Dot, Loading, Page, Stat } from "../components/ui";
import { useLive, useResource } from "../hooks/effects";
import { clock, date, deviceName, distance, distanceUnit, number } from "../lib/format";
import { router } from "../lib/router";
import { t } from "../i18n";

export function ActivityRow({ activity, showGarmin = false }: { activity: Activity; showGarmin?: boolean }) {
  return (
    <tr onClick={() => router.go(`/activities/${activity.id}`)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && router.go(`/activities/${activity.id}`)}>
      <td>
        {activity.name}
        {activity.status === "incomplete" && <span className="badge warn">{t.badges.incomplete}</span>}
        {activity.status === "interrupted" && <span className="badge warn">{t.badges.interrupted}</span>}
      </td>
      <td>{date(activity.started_at)}</td>
      <td className="num">{clock(activity.duration_seconds)}</td>
      <td className="num">{distance(activity.distance_meters)} {distanceUnit()}</td>
      <td className="num">{number(activity.average_power)} W</td>
      {showGarmin && <td className="garmin-cell"><GarminIcon status={activity.sync_status} /></td>}
    </tr>
  );
}

export function Dashboard() {
  const { data, error } = useResource("dashboard", () => api<Data>("/api/dashboard"));
  const { devices } = useLive();
  if (!data) return <Page title={t.nav.dashboard}><Loading error={error} /></Page>;
  return (
    <Page title={t.nav.dashboard} actions={<button className="primary" onClick={() => router.go("/free-ride")}>{t.dashboard.ride}</button>}>
      <section className="stats card">
        <Stat label={t.dashboard.activities} value={data.count} />
        <Stat label={t.dashboard.trainingTime} value={clock(data.duration_seconds)} />
        <Stat label={t.dashboard.distance} value={distance(data.distance_meters)} unit={distanceUnit()} />
        <Stat label={t.dashboard.averagePower} value={number(data.average_power)} unit="W" />
        <Stat label={t.dashboard.averageHeartRate} value={number(data.average_heart_rate)} unit="bpm" />
      </section>
      {data.progress && (
        <div className="columns">
          <div className="grow"><LevelCard progress={data.progress} /></div>
          <div className="grow"><AchievementsCard progress={data.progress} /></div>
        </div>
      )}
      <div className="columns">
        <section className="card grow">
          <h2>{t.dashboard.recent}</h2>
          {data.recent.length ? (
            <table>
              <tbody>{data.recent.map((a) => <ActivityRow key={a.id} activity={a} />)}</tbody>
            </table>
          ) : (
            <p className="muted">{t.dashboard.empty}</p>
          )}
        </section>
        <div className="side">
          <section className="card">
            <h2>{t.dashboard.sensors}</h2>
            {devices && Object.entries(devices).map(([kind, status]) => (
              <p key={kind} className="device-line">
                <Dot state={status.state} /> <strong>{t.devices[kind as DeviceKind]}</strong>
                <span className="muted">{deviceName(status.device_id, status.name) ?? t.states[status.state]}</span>
              </p>
            ))}
            <button onClick={() => router.go("/devices")}>{t.dashboard.manage}</button>
          </section>
          <section className="card">
            <h2>{t.dashboard.recentWorkouts}</h2>
            {data.recent_workouts.length ? data.recent_workouts.map((w) => <p key={w.id}>{w.name}</p>) : <p className="muted">{t.dashboard.noWorkouts}</p>}
            <button onClick={() => router.go("/workouts")}>{t.dashboard.openWorkouts}</button>
          </section>
        </div>
      </div>
    </Page>
  );
}
