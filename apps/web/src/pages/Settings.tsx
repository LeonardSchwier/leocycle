import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { Activity, GarminStatus, Profile } from "../api/types";
import { ProfileForm } from "../components/ProfileForm";
import { syncName } from "../components/sync";
import { Loading, Page } from "../components/ui";
import { useResource } from "../hooks/effects";
import { clock, date } from "../lib/format";
import { report } from "../lib/store";

function Uploads({ onUpload, busy, version }: { onUpload: (path: string) => void; busy: boolean; version: number }) {
  const { data, error } = useResource(`uploads:${version}`, () => api<{ activities: Activity[] }>("/api/activities"));
  if (!data) return <Loading error={error} />;
  const rides = data.activities.filter((a) => a.status === "completed" || a.status === "incomplete");
  const open = rides.filter((a) => !a.simulated && a.sync_status === null);
  return (
    <>
      <h3>Vergangene Fahrten</h3>
      {!rides.length && <p className="muted">Noch keine gespeicherten Fahrten.</p>}
      {rides.map((a) => (
        <div key={a.id} className="row found">
          <span className="grow">
            <strong>{a.name}</strong>
            <br />
            <span className="muted">{date(a.started_at)} · {clock(a.duration_seconds)} · {a.simulated ? "Simulation, wird nicht hochgeladen" : syncName(a.sync_status)}</span>
          </span>
          {!a.simulated && a.sync_status === null && <button onClick={() => onUpload(`queue/${a.id}`)} disabled={busy}>Hochladen</button>}
        </div>
      ))}
      {open.length > 1 && <button onClick={() => onUpload("queue")} disabled={busy}>Alle {open.length} neuen hochladen</button>}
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
      <h2>Garmin Connect (optional)</h2>
      <p className="muted">
        Inoffizielle Schnittstelle, die sich jederzeit ändern kann. Nur beim Anmelden und Hochladen wird das Internet benutzt. Die Sitzung liegt
        im System-Schlüsselbund, das Passwort wird nicht gespeichert.
      </p>
      {data.mfa_pending ? (
        <div className="row">
          <label>Bestätigungscode<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" /></label>
          <button className="primary" onClick={() => run("mfa", { code })} disabled={busy}>Bestätigen</button>
        </div>
      ) : data.connected ? (
        <>
          <p><strong>Verbunden.</strong> {data.uploaded} hochgeladen, {data.pending} ausstehend.</p>
          {data.last_error && <p className="error-text">{data.last_error}</p>}
          <label className="check">
            <input type="checkbox" checked={data.auto_upload} onChange={(e) => run("settings", { auto_upload: e.target.checked })} />
            Abgeschlossene Aktivitäten automatisch hochladen
          </label>
          <div className="row">
            <button onClick={() => run("sync")} disabled={busy}>Jetzt synchronisieren</button>
            <button className="danger" onClick={() => run("disable")} disabled={busy}>Deaktivieren und Sitzung löschen</button>
          </div>
          <Uploads onUpload={(path) => void run(path)} busy={busy} version={version} />
        </>
      ) : (
        <form onSubmit={login} className="form">
          <label>E-Mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
          <label>Passwort<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
          <button type="submit" disabled={busy}>{busy ? "Anmeldung läuft …" : "Garmin aktivieren"}</button>
        </form>
      )}
    </section>
  );
}

export function Settings({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  return (
    <Page title="Einstellungen">
      <div className="columns">
        <ProfileForm profile={profile} onSaved={onSaved} />
        <Garmin />
      </div>
    </Page>
  );
}
