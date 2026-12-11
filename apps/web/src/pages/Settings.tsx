import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { GarminStatus, Profile } from "../api/types";
import { ProfileForm } from "../components/ProfileForm";
import { Loading, Page } from "../components/ui";
import { useResource } from "../hooks/effects";
import { report } from "../lib/store";

function Garmin() {
  const { data, error, reload } = useResource("garmin", () => api<GarminStatus>("/api/garmin/status"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(path: string, body?: unknown) {
    setBusy(true);
    try {
      await api(`/api/garmin/${path}`, "POST", body);
    } catch (problem) {
      report(problem);
    }
    setBusy(false);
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
