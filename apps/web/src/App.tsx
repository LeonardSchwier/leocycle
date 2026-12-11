import { useState } from "react";
import { api } from "./api/client";
import type { Activity, Camera, Profile } from "./api/types";
import { ProfileForm } from "./components/ProfileForm";
import { DEVICE_NAMES, Dot, Loading } from "./components/ui";
import { useLive, usePath, useResource } from "./hooks/effects";
import { date, km } from "./lib/format";
import { router } from "./lib/router";
import { live, report } from "./lib/store";
import { Activities, ActivityDetail } from "./pages/Activities";
import { Dashboard } from "./pages/Dashboard";
import { Devices } from "./pages/Devices";
import { Ride } from "./pages/Ride";
import { RoutesPage } from "./pages/Routes";
import { Settings } from "./pages/Settings";
import { Workouts } from "./pages/Workouts";

const NAVIGATION: [string, string][] = [
  ["/", "Dashboard"],
  ["/free-ride", "Free Ride"],
  ["/workouts", "Workouts"],
  ["/activities", "Aktivitäten"],
  ["/world", "Welt"],
  ["/devices", "Geräte"],
  ["/settings", "Einstellungen"],
];

function Notices() {
  const { notices } = useLive();
  return (
    <div className="notices" aria-live="polite">
      {notices.map((n) => (
        <button key={n.id} className={`notice ${n.kind}`} onClick={() => live.dismiss(n.id)}>{n.message}</button>
      ))}
    </div>
  );
}

function Recovery({ state }: { state: string }) {
  const { data, reload } = useResource(`recovery:${state}`, () => api<{ activities: Activity[] }>("/api/recovery"));
  const activity = data?.activities[0];
  if (!activity) return null;
  async function recover(action: "resume" | "save" | "discard") {
    if (action === "discard" && !window.confirm("Unterbrochene Aufzeichnung wirklich löschen?")) return;
    try {
      await api(`/api/recovery/${activity!.id}`, "POST", { action });
      if (action === "resume") router.go("/ride");
    } catch (error) {
      report(error);
    }
    reload();
  }
  return (
    <div className="overlay">
      <div className="card dialog">
        <h2>Unterbrochene Fahrt gefunden</h2>
        <p>{activity.name} · {date(activity.started_at)} · {km(activity.distance_meters, 2)} km</p>
        <div className="row">
          <button className="primary" onClick={() => recover("resume")}>Fortsetzen</button>
          <button onClick={() => recover("save")}>Als unvollständig speichern</button>
          <button className="danger" onClick={() => recover("discard")}>Verwerfen</button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const path = usePath();
  const { telemetry, devices, online } = useLive();
  const profile = useResource("profile", () => api<{ profile: Profile | null; workout_ftp_watts: number | null }>("/api/profile"));
  const [camera, setCamera] = useState<Camera | null>(null);

  if (!profile.data)
    return (
      <div className="setup">
        <Loading error={profile.error} />
        {profile.error && <button onClick={profile.reload}>Erneut versuchen</button>}
      </div>
    );

  const stored = profile.data.profile;
  if (!stored)
    return (
      <div className="setup">
        <img src="/favicon.svg" alt="" width={96} height={96} />
        <h1>Willkommen bei leocycle</h1>
        <p>Für eine realistische Fahrphysik braucht die App ein paar Werte. Sie bleiben auf diesem Rechner.</p>
        <ProfileForm profile={null} onSaved={profile.reload} />
        <Notices />
      </div>
    );

  const current = { ...stored, preferred_camera: camera ?? stored.preferred_camera };
  function changeCamera(next: Camera) {
    setCamera(next);
    api("/api/profile/camera", "PUT", { preferred_camera: next }).catch(report);
  }
  const saved = () => {
    setCamera(null);
    profile.reload();
  };

  if (path === "/ride")
    return (
      <>
        <Ride profile={current} onCamera={changeCamera} />
        <Notices />
      </>
    );

  const riding = telemetry && telemetry.state !== "idle";
  const detail = /^\/activities\/([a-f0-9]+)$/.exec(path);
  return (
    <div className="shell">
      <nav>
        <button className="brand" onClick={() => router.go("/")}>
          <img src="/favicon.svg" alt="" width={36} height={36} /> leocycle
        </button>
        {NAVIGATION.map(([to, text]) => (
          <button key={to} className={path === to || (to !== "/" && path.startsWith(to)) ? "active" : ""} onClick={() => router.go(to)}>
            {text}
          </button>
        ))}
        {riding && <button className="primary" onClick={() => router.go("/ride")}>Zur laufenden Fahrt</button>}
        <div className="nav-status">
          {devices && Object.entries(devices).map(([kind, s]) => (
            <span key={kind}><Dot state={s.state} /> {DEVICE_NAMES[kind as keyof typeof DEVICE_NAMES]}</span>
          ))}
          {!online && <span className="error-text">Backend nicht verbunden</span>}
        </div>
      </nav>
      {path === "/free-ride" ? <RoutesPage key="free" title="Free Ride" />
        : path === "/world" ? <RoutesPage key="world" title="Welt & Strecken" />
        : path === "/workouts" ? <Workouts ftp={current.ftp_watts} assumedFtp={profile.data.workout_ftp_watts} />
        : detail ? <ActivityDetail id={detail[1]} />
        : path === "/activities" ? <Activities />
        : path === "/devices" ? <Devices />
        : path === "/settings" ? <Settings profile={current} onSaved={saved} />
        : <Dashboard />}
      <Recovery state={telemetry?.state ?? "idle"} />
      <Notices />
    </div>
  );
}
