import { useRef, useState } from "react";
import { api } from "../api/client";
import type { Activity, Camera, Profile, RouteDetail, Telemetry } from "../api/types";
import { Loading, ProfileLine, WorkoutBars } from "../components/ui";
import { useKeys, useLive, useMounted, useResource } from "../hooks/effects";
import { clock, km, number, short } from "../lib/format";
import { router } from "../lib/router";
import { frameLoop } from "../lib/scheduler";
import { live, report } from "../lib/store";
import { World } from "../world/world";

const PAUSE_REASONS: Record<string, string> = {
  trainer_lost: "Verbindung zum Trainer verloren. Die Fahrt wartet.",
  unattended: "Kein Browserfenster war verbunden.",
  recovered: "Wiederhergestellte Fahrt.",
};

function Scene({ route, profile, camera }: { route: RouteDetail; profile: Profile; camera: Camera }) {
  const world = useRef<World | null>(null);
  const view = useRef(camera);
  const [problem, setProblem] = useState("");
  if (view.current !== camera) {
    view.current = camera;
    world.current?.setCamera(camera);
  }
  const ref = useMounted<HTMLDivElement>(
    (element) => {
      try {
        world.current = new World(element, route, {
          quality: profile.graphics_quality,
          camera: view.current,
          position: live.get().telemetry?.position ?? 0,
          onContext: (lost) => setProblem(lost ? "Grafikkontext verloren. Wird wiederhergestellt …" : ""),
        });
      } catch (error) {
        setProblem("3D-Darstellung nicht verfügbar (WebGL fehlt). Die Fahrt läuft weiter.");
        report(error);
        return () => {};
      }
      const stop = frameLoop((seconds, now) => {
        const { telemetry, receivedAt } = live.get();
        world.current?.frame(seconds, {
          position: telemetry?.position ?? 0,
          speed: (telemetry?.speed ?? 0) / 3.6,
          cadence: telemetry?.cadence ?? 0,
          age: (now - receivedAt) / 1000,
          moving: telemetry?.state === "running",
        });
      });
      return () => {
        stop();
        world.current?.dispose();
        world.current = null;
      };
    },
    `${route.id}:${profile.graphics_quality}`,
  );
  return (
    <>
      <div className="scene" ref={ref} />
      {problem && <p className="scene-problem">{problem}</p>}
    </>
  );
}

function Big({ label, value, unit, className = "", digits = 3 }: { label: string; value: string | number; unit?: string; className?: string; digits?: number }) {
  return (
    <div className={`metric ${className}`}>
      <span className="metric-label">{label}</span>
      <span className="metric-value" style={{ minWidth: `${digits}ch` }}>{value}</span>
      {unit && <span className="metric-unit">{unit}</span>}
    </div>
  );
}

function WorkoutPanel({ telemetry }: { telemetry: Telemetry }) {
  const workout = telemetry.workout;
  const { data } = useResource("workouts-hud", () => api<{ workouts: { name: string; segments: import("../api/types").Segment[] }[] }>("/api/workouts"));
  if (!workout) return null;
  const target = workout.target_watts;
  const actual = telemetry.power_3s ?? null;
  const delta = target !== null && actual !== null ? actual - target : null;
  const tolerance = target !== null ? Math.max(target * 0.05, 8) : 0;
  const status = delta === null ? "" : Math.abs(delta) <= tolerance ? "on" : delta < 0 ? "under" : "over";
  const segments = data?.workouts.find((w) => w.name === workout.name)?.segments;
  return (
    <aside className="workout-panel">
      <strong>{workout.name}</strong>
      {workout.finished ? (
        <p className="big-text">Workout geschafft. Du fährst frei weiter.</p>
      ) : (
        <>
          <p className="muted">Schritt {workout.index + 1} von {workout.count}</p>
          <div className={`target ${status}`}>
            <Big label="Ziel" value={number(target)} unit="W" />
            <Big label="Ist (3 s)" value={number(actual)} unit="W" />
          </div>
          <p className={`delta ${status}`}>
            {delta === null ? "Frei fahren" : status === "on" ? "Im Zielbereich" : `${number(Math.abs(delta))} W ${status === "under" ? "zu wenig" : "zu viel"}`}
            {target !== null && ` · Ziel ${number(target - tolerance)}–${number(target + tolerance)} W`}
          </p>
          <Big
            label="Verbleibend"
            value={workout.remaining_seconds !== null ? short(workout.remaining_seconds) : `${number(workout.remaining_meters)} m`}
          />
          <p>
            Danach:{" "}
            {workout.next_step
              ? `${workout.next_step.target_watts === null ? "ohne Ziel" : `${number(workout.next_step.target_watts)} W`} · ${workout.next_step.duration_seconds ? short(workout.next_step.duration_seconds) : `${workout.next_step.distance_meters} m`}`
              : "Ende"}
          </p>
        </>
      )}
      {segments && <WorkoutBars segments={segments} ftp={telemetry.ftp ?? 200} current={workout.index} />}
      <div className="progress" role="progressbar" aria-valuenow={Math.round(workout.progress * 100)}>
        <span style={{ width: `${workout.progress * 100}%` }} />
      </div>
    </aside>
  );
}

function Hud({ t }: { t: Telemetry }) {
  const lost = (key: "power" | "heart_rate" | "cadence") => (t.quality[key] === "lost" ? "lost" : "");
  return (
    <div className="hud">
      <div className="hud-main">
        <Big label="Leistung" value={number(t.power)} unit={t.power_zone ? `W · ${t.power_zone}` : "W"} className={`power ${lost("power")}`} />
        <Big label="3 s" value={number(t.power_3s)} unit="W" />
        <Big label="Puls" value={number(t.heart_rate)} unit={t.heart_zone ? `bpm · ${t.heart_zone}` : "bpm"} className={lost("heart_rate")} />
        <Big label="Tempo" digits={4} value={number(t.speed, 1)} unit="km/h" />
        <Big label="Kadenz" value={number(t.cadence)} unit="rpm" className={lost("cadence")} />
        <Big label="Steigung" digits={5} value={number(t.grade, 1)} unit="%" />
        <Big label="Distanz" digits={6} value={km(t.distance, 2)} unit="km" />
        <Big label="Zeit" digits={7} value={clock(t.elapsed_time)} />
      </div>
      <div className="hud-minor">
        <Big label="Ø Leistung" value={number(t.average_power)} unit="W" />
        <Big label="10 s" value={number(t.power_10s)} unit="W" />
        <Big label="30 s" value={number(t.power_30s)} unit="W" />
        <Big label="NP" value={number(t.normalized_power)} unit="W" />
        <Big label="VI" digits={4} value={number(t.variability_index, 2)} />
        <Big label="Ø Tempo" digits={4} value={number(t.average_speed, 1)} unit="km/h" />
        <Big label="Höhenmeter" digits={4} value={number(t.ascent)} unit="m" />
        <Big label="Kalorien ≈" digits={4} value={number(t.kcal)} unit="kcal" />
      </div>
    </div>
  );
}

function SimControl() {
  const [power, setPower] = useState(180);
  return (
    <label className="sim-control">
      Simulierte Leistung: {power} W
      <input
        type="range" min={0} max={500} step={10} value={power}
        onChange={(e) => {
          setPower(Number(e.target.value));
          api("/api/sim/rider", "POST", { power: Number(e.target.value) }).catch(report);
        }}
      />
    </label>
  );
}

export function Ride({ profile, onCamera }: { profile: Profile; onCamera: (camera: Camera) => void }) {
  const { telemetry: t, online } = useLive();
  const [ending, setEnding] = useState(false);
  const route = useResource(`ride-route:${t?.route_id ?? ""}`, () =>
    t?.route_id ? api<RouteDetail>(`/api/routes/${t.route_id}`) : Promise.resolve(null),
  );
  const camera = profile.preferred_camera;
  const toggleCamera = () => onCamera(camera === "first" ? "third" : "first");
  const act = (action: "pause" | "resume") => api(`/api/ride/${action}`, "POST").catch(report);
  const togglePause = () => t && act(t.state === "running" ? "pause" : "resume");

  useKeys((event) => {
    if (event.repeat || event.target instanceof HTMLInputElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      void togglePause();
    }
    if (event.key.toLowerCase() === "c") toggleCamera();
  });

  async function finish() {
    try {
      const activity = await api<Activity>("/api/ride/finish", "POST");
      router.go(`/activities/${activity.id}`);
    } catch (error) {
      report(error);
    }
  }

  async function discard() {
    if (!window.confirm("Diese Fahrt wirklich verwerfen? Die Aufzeichnung wird gelöscht.")) return;
    await api("/api/ride/discard", "POST").catch(report);
    router.go("/");
  }

  if (!t || t.state === "idle")
    return (
      <main className="ride empty">
        <p>Es läuft keine Fahrt.</p>
        <button className="primary" onClick={() => router.go("/free-ride")}>Strecke wählen</button>
      </main>
    );

  const length = route.data?.length_m;
  return (
    <main className="ride">
      {route.data ? <Scene route={route.data} profile={profile} camera={camera} /> : <Loading error={route.error} />}
      <Hud t={t} />
      <WorkoutPanel telemetry={t} />
      {!online && <p className="scene-problem">Verbindung zum Backend unterbrochen …</p>}
      <footer className="ride-bar">
        <div className="grow">
          {route.data && length && (
            <>
              <span className="muted">{route.data.name}{t.simulated && " · Simulation"}{t.erg && " · ERG"}</span>
              <ProfileLine values={route.data.profile} marker={(t.position ?? 0) / length} />
            </>
          )}
        </div>
        {t.simulated && <SimControl />}
        <button onClick={toggleCamera} title="Taste C">{camera === "first" ? "Third Person" : "First Person"}</button>
        <button className="primary" onClick={togglePause} title="Leertaste">{t.state === "running" ? "Pause" : "Fortsetzen"}</button>
        <button onClick={() => setEnding(true)}>Beenden</button>
      </footer>
      {(t.state === "paused" || ending) && (
        <div className="overlay">
          <div className="card dialog">
            <h2>{ending ? "Fahrt beenden?" : "Pause"}</h2>
            {t.pause_reason && PAUSE_REASONS[t.pause_reason] && <p>{PAUSE_REASONS[t.pause_reason]}</p>}
            <p>{clock(t.elapsed_time)} · {km(t.distance, 2)} km · Ø {number(t.average_power)} W</p>
            <div className="row">
              <button className="primary" onClick={() => (ending ? setEnding(false) : act("resume"))}>{ending ? "Weiterfahren" : "Fortsetzen"}</button>
              <button onClick={finish}>Speichern & beenden</button>
              <button className="danger" onClick={discard}>Verwerfen</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
