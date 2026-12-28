import { FullscreenButton } from "./components/FullscreenButton";
import { Fragment, useState } from "react";
import { api } from "./api/client";
import type { Activity, Camera, DeviceKind, Profile } from "./api/types";
import { ProfileForm } from "./components/ProfileForm";
import { LanguagePicker } from "./components/LanguagePicker";
import { DemoBanner, Dot, Loading } from "./components/ui";
import { t } from "./i18n";
import { useLive, useMounted, usePath, useResource } from "./hooks/effects";
import { date, distance, distanceUnit, setUnits } from "./lib/format";
import { asset } from "./lib/base";
import { router } from "./lib/router";
import { live, report } from "./lib/store";
import { Activities, ActivityDetail } from "./pages/Activities";
import { Dashboard } from "./pages/Dashboard";
import { Devices } from "./pages/Devices";
import { Ride } from "./pages/Ride";
import { RoutesPage } from "./pages/Routes";
import { Settings } from "./pages/Settings";
import { Workouts } from "./pages/Workouts";

const navigation = (): [string, string][] => [
  ["/", t.nav.dashboard],
  ["/free-ride", t.nav.freeRide],
  ["/workouts", t.nav.workouts],
  ["/activities", t.nav.activities],
  ["/world", t.nav.world],
  ["/devices", t.nav.devices],
  ["/settings", t.nav.settings],
];

function Hero() {
  const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = useMounted<HTMLDivElement>((element) => {
    let gone = false;
    let stop = () => {};
    import("./world/hero").then(({ startHero }) => {
      if (!gone) stop = startHero(element, still);
    }, report);
    return () => {
      gone = true;
      stop();
    };
  }, "hero");
  return (
    <header className="hero">
      <div className="hero-scene" ref={scene} />
      <div className="hero-title">
        <img src={asset("favicon.svg")} alt="" width={72} height={72} />
        <h1>{t.setup.welcome}</h1>
        <p>{t.setup.intro}</p>
      </div>
    </header>
  );
}

function Notices() {
  const { notices } = useLive();
  return (
    <div className="notices" aria-live="polite">
      {notices.map((n) => (
        <button key={n.id} className={`notice ${n.kind}${n.fading ? " fading" : ""}`} onClick={() => live.dismiss(n.id)}>{n.message}</button>
      ))}
    </div>
  );
}

function Recovery({ state, onSettled }: { state: string; onSettled?: () => void }) {
  const { data, reload } = useResource(`recovery:${state}`, () => api<{ activities: Activity[] }>("/api/recovery"));
  const activity = data?.activities[0];
  if (!activity) return null;
  async function recover(action: "resume" | "save" | "discard") {
    if (action === "discard" && !window.confirm(t.recovery.confirmDiscard)) return;
    try {
      await api(`/api/recovery/${activity!.id}`, "POST", { action });
      if (action === "resume") router.go("/ride");
    } catch (error) {
      report(error);
    }
    reload();
    onSettled?.();
  }
  return (
    <div className="overlay">
      <div className="card dialog">
        <h2>{t.recovery.title}</h2>
        <p>{activity.name} · {date(activity.started_at)} · {distance(activity.distance_meters, 2)} {distanceUnit()}</p>
        <div className="row">
          <button className="primary" onClick={() => recover("resume")}>{t.resume}</button>
          <button onClick={() => recover("save")}>{t.recovery.keep}</button>
          <button className="danger" onClick={() => recover("discard")}>{t.discard}</button>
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
  const [settled, setSettled] = useState(0);

  if (!profile.data)
    return (
      <div className="setup setup-body">
        <Loading error={profile.error} />
        {profile.error && <button onClick={profile.reload}>{t.retry}</button>}
      </div>
    );

  const stored = profile.data.profile;
  if (!stored)
    return (
      <div className="setup">
        <DemoBanner />
        <Hero />
        <div className="setup-body">
          <div className="row"><LanguagePicker /><FullscreenButton /></div>
          <ProfileForm profile={null} onSaved={profile.reload} />
        </div>
        <Notices />
      </div>
    );

  const current = { ...stored, preferred_camera: camera ?? stored.preferred_camera };
  setUnits(current.units);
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
        {telemetry?.state === "idle" && <Recovery state="idle" />}
        <Notices />
      </>
    );

  const riding = telemetry && telemetry.state !== "idle";
  const detail = /^\/activities\/([a-f0-9]+)$/.exec(path);
  return (
    <>
    <DemoBanner />
    <div className="shell">
      <nav>
        <button className="brand" onClick={() => router.go("/")}>
          <img src={asset("favicon.svg")} alt="" width={36} height={36} /> leocycle
        </button>
        {navigation().map(([to, text]) => (
          <button key={to} className={path === to || (to !== "/" && path.startsWith(to)) ? "active" : ""} onClick={() => router.go(to)}>
            {text}
          </button>
        ))}
        {riding && <button className="primary" onClick={() => router.go("/ride")}>{t.nav.toRide}</button>}
        <FullscreenButton />
        <div className="nav-status">
          {devices && Object.entries(devices).map(([kind, s]) => (
            <span key={kind}><Dot state={s.state} /> {t.devices[kind as DeviceKind]}</span>
          ))}
          {!online && <span className="error-text">{t.nav.offline}</span>}
        </div>
      </nav>
      <Fragment key={settled}>
        {path === "/free-ride" ? <RoutesPage key="free" title={t.nav.freeRide} />
          : path === "/world" ? <RoutesPage key="world" title={t.routes.world} />
          : path === "/workouts" ? <Workouts ftp={current.ftp_watts} assumedFtp={profile.data.workout_ftp_watts} />
          : detail ? <ActivityDetail id={detail[1]} ftp={current.ftp_watts} onProfileChanged={saved} />
          : path === "/activities" ? <Activities />
          : path === "/devices" ? <Devices />
          : path === "/settings" ? <Settings profile={current} onSaved={saved} />
          : <Dashboard />}
      </Fragment>
      <Recovery state={telemetry?.state ?? "idle"} onSettled={() => setSettled((count) => count + 1)} />
      <Notices />
    </div>
    </>
  );
}
