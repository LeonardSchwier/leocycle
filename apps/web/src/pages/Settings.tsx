import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { Activity, GarminStatus, Profile } from "../api/types";
import { ProfileForm } from "../components/ProfileForm";
import { LanguagePicker } from "../components/LanguagePicker";
import { Loading, Page } from "../components/ui";
import { useResource } from "../hooks/effects";
import { demo } from "../lib/base";
import { clock, date } from "../lib/format";
import { report } from "../lib/store";
import { t } from "../i18n";

function Uploads({ onUpload, busy, version }: { onUpload: (path: string) => void; busy: boolean; version: number }) {
  const { data, error } = useResource(`uploads:${version}`, () => api<{ activities: Activity[] }>("/api/activities"));
  if (!data) return <Loading error={error} />;
  const rides = data.activities.filter((a) => a.status === "completed" || a.status === "incomplete");
  const open = rides.filter((a) => !a.simulated && a.sync_status === null);
  return (
    <>
      <h3>{t.garmin.past}</h3>
      {!rides.length && <p className="muted">{t.garmin.noRides}</p>}
      {rides.map((a) => (
        <div key={a.id} className="row found">
          <span className="grow">
            <strong>{a.name}</strong>
            <br />
            <span className="muted">{date(a.started_at)} · {clock(a.duration_seconds)} · {a.simulated ? t.garmin.simulatedRide : t.garmin.status[a.sync_status ?? "none"]}</span>
          </span>
          {!a.simulated && a.sync_status === null && <button onClick={() => onUpload(`queue/${a.id}`)} disabled={busy}>{t.garmin.upload}</button>}
        </div>
      ))}
      {open.length > 1 && <button onClick={() => onUpload("queue")} disabled={busy}>{t.garmin.uploadAll(open.length)}</button>}
    </>
  );
}

function Garmin() {
  const { data, error, reload } = useResource("garmin", () => api<GarminStatus>("/api/garmin/status"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  async function run(path: string, body?: unknown) {
    setBusy(true);
    try {
      await api(`/api/garmin/${path}`, "POST", body);
    } catch (problem) {
      report(problem);
    }
    setBusy(false);
    setVersion((previous) => previous + 1);
    reload();
  }

  function login(event: FormEvent) {
    event.preventDefault();
    void run("connect", { email, password }).then(() => setPassword(""));
  }

  if (!data) return <Loading error={error} />;
  return (
    <section className="card form">
      <h2>{t.garmin.title}</h2>
      <p className="muted">
        {t.garmin.about}
      </p>
      {data.mfa_pending ? (
        <div className="row">
          <label>{t.garmin.code}<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" /></label>
          <button className="primary" onClick={() => run("mfa", { code })} disabled={busy}>{t.garmin.confirm}</button>
        </div>
      ) : data.connected ? (
        <>
          <p><strong>{t.garmin.connected}</strong> {t.garmin.counts(data.uploaded, data.pending)}</p>
          {data.last_error && <p className="error-text">{data.last_error}</p>}
          <label className="check">
            <input type="checkbox" checked={data.auto_upload} onChange={(e) => run("settings", { auto_upload: e.target.checked })} />
            {t.garmin.auto}
          </label>
          <div className="row">
            <button onClick={() => run("sync")} disabled={busy}>{t.garmin.sync}</button>
            <button className="danger" onClick={() => run("disable")} disabled={busy}>{t.garmin.disable}</button>
          </div>
          <Uploads onUpload={(path) => void run(path)} busy={busy} version={version} />
        </>
      ) : (
        <form onSubmit={login} className="form">
          <label>{t.garmin.email}<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
          <label>{t.garmin.password}<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
          <button type="submit" disabled={busy}>{busy ? t.garmin.signingIn : t.garmin.enable}</button>
        </form>
      )}
    </section>
  );
}

export function Settings({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  return (
    <Page title={t.settings.title}>
      <div className="columns">
        <ProfileForm profile={profile} onSaved={onSaved} />
        <div className="settings-side">
          <section className="card form">
            <h2>{t.settings.general}</h2>
            <LanguagePicker />
          </section>
          {demo ? (
            <section className="card form">
              <h2>{t.garmin.title}</h2>
              <p className="muted">{t.demo.garmin}</p>
            </section>
          ) : (
            <Garmin />
          )}
        </div>
      </div>
    </Page>
  );
}
