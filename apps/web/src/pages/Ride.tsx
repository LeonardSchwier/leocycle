import { FullscreenButton } from "../components/FullscreenButton";
import { useRef, useState } from "react";
import { api } from "../api/client";
import type { Activity, Camera, Profile, RouteDetail, Telemetry } from "../api/types";
import { Course } from "../components/Course";
import { DemoBanner, Loading, ProfileLine, WorkoutBars } from "../components/ui";
import { useKeys, useLive, useMounted, useResource } from "../hooks/effects";
import { clock, distance, distanceUnit, number, short, speed, speedUnit } from "../lib/format";
import { router } from "../lib/router";
import { frameLoop } from "../lib/scheduler";
import { live, report } from "../lib/store";
import type { World } from "../world/world";
import type { Scenery } from "../api/types";
import { t } from "../i18n";

function Scene({ route, scenery, profile, camera }: { route: RouteDetail; scenery: Scenery | null; profile: Profile; camera: Camera }) {
  const world = useRef<World | null>(null);
  const view = useRef(camera);
  const [problem, setProblem] = useState("");
  if (view.current !== camera) {
    view.current = camera;
    world.current?.setCamera(camera);
  }
  const ref = useMounted<HTMLDivElement>(
    (element) => {
      let gone = false;
      let stop = () => {};
      const failed = (error: unknown) => {
        setProblem(t.ride.noWebgl);
        report(error);
      };
      import("../world/world").then(({ World }) => {
        if (gone) return;
        try {
          world.current = new World(element, route, {
            scenery,
            quality: profile.graphics_quality,
            camera: view.current,
            position: live.get().telemetry?.position ?? 0,
            onContext: (lost) => setProblem(lost ? t.ride.contextLost : ""),
          });
        } catch (error) {
          failed(error);
          return;
        }
        const loop = frameLoop((seconds, now, elapsed) => {
          const { telemetry, receivedAt } = live.get();
          world.current?.frame(seconds, elapsed, {
            position: telemetry?.position ?? 0,
            speed: (telemetry?.speed ?? 0) / 3.6,
            cadence: telemetry?.cadence ?? 0,
            age: (now - receivedAt) / 1000,
            moving: telemetry?.state === "running",
            grade: telemetry?.grade ?? 0,
            power: telemetry?.power ?? 0,
          });
        });
        stop = () => {
          loop();
          world.current?.dispose();
          world.current = null;
        };
      }, failed);
      return () => {
        gone = true;
        stop();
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
  const { data } = useResource("workouts-hud", () => api<{ workouts: { id: string; segments: import("../api/types").Segment[] }[] }>("/api/workouts"));
  if (!workout) return null;
  const target = workout.target_watts;
  const actual = telemetry.power_3s ?? null;
  const delta = target !== null && actual !== null ? actual - target : null;
  const tolerance = target !== null ? Math.max(target * 0.05, 8) : 0;
  const status = delta === null ? "" : Math.abs(delta) <= tolerance ? "on" : delta < 0 ? "under" : "over";
  const segments = data?.workouts.find((w) => w.id === workout.workout_id)?.segments;
  return (
    <aside className="workout-panel">
      <strong>{workout.name}</strong>
      {workout.finished ? (
        <p className="big-text">{t.ride.done}</p>
      ) : (
        <>
          <p className="muted">{t.ride.step(workout.index + 1, workout.count)}</p>
          <div className={`target ${status}`}>
            <Big label={t.ride.target} value={number(target)} unit="W" />
            <Big label={t.ride.actual} value={number(actual)} unit="W" />
          </div>
          <p className={`delta ${status}`}>
            {delta === null ? t.ride.free : status === "on" ? t.ride.onTarget : (status === "under" ? t.ride.under : t.ride.over)(number(Math.abs(delta)))}
            {target !== null && ` · ${t.ride.range(number(target - tolerance), number(target + tolerance))}`}
          </p>
          <Big
            label={t.ride.remaining}
            value={workout.remaining_seconds !== null ? short(workout.remaining_seconds) : `${number(workout.remaining_meters)} m`}
          />
          <p>
            {t.ride.next}:{" "}
            {workout.next_step
              ? `${workout.next_step.target_watts === null ? t.ride.noTarget : `${number(workout.next_step.target_watts)} W`} · ${workout.next_step.duration_seconds ? short(workout.next_step.duration_seconds) : `${workout.next_step.distance_meters} m`}`
              : t.ride.end}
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

function Hud({ live: now }: { live: Telemetry }) {
  const lost = (key: "power" | "heart_rate" | "cadence") => (now.quality[key] === "lost" ? "lost" : "");
  return (
    <div className="hud">
      <div className="hud-main">
        <Big label={t.ride.power} value={number(now.power)} unit={now.power_zone ? `W · ${now.power_zone}` : "W"} className={`power ${lost("power")}`} />
        <Big label="3 s" value={number(now.power_3s)} unit="W" />
        <Big label={t.ride.heartRate} value={number(now.heart_rate)} unit={now.heart_zone ? `bpm · ${now.heart_zone}` : "bpm"} className={lost("heart_rate")} />
        <Big label={t.ride.speed} digits={4} value={speed(now.speed)} unit={speedUnit()} />
        <Big label={t.ride.cadence} value={number(now.cadence)} unit="rpm" className={lost("cadence")} />
        <Big label={t.ride.grade} digits={5} value={number(now.grade, 1)} unit="%" />
        <Big label={t.ride.distance} digits={6} value={distance(now.distance, 2)} unit={distanceUnit()} />
        <Big label={t.ride.time} digits={7} value={clock(now.elapsed_time)} />
      </div>
      <div className="hud-minor">
        <Big label={t.ride.averagePower} value={number(now.average_power)} unit="W" />
        <Big label="10 s" value={number(now.power_10s)} unit="W" />
        <Big label="30 s" value={number(now.power_30s)} unit="W" />
        <Big label="NP" value={number(now.normalized_power)} unit="W" />
        <Big label="VI" digits={4} value={number(now.variability_index, 2)} />
        <Big label={t.ride.averageSpeed} digits={4} value={speed(now.average_speed)} unit={speedUnit()} />
        <Big label={t.ride.ascent} digits={4} value={number(now.ascent)} unit="m" />
        <Big label={t.ride.calories} digits={4} value={number(now.kcal)} unit="kcal" />
      </div>
    </div>
  );
}

function SimControl() {
  const [power, setPower] = useState(180);
  return (
    <label className="sim-control">
      {t.ride.simPower(power)}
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
  const { telemetry: ride, online } = useLive();
  const [ending, setEnding] = useState(false);
  const route = useResource(`ride-route:${ride?.route_id ?? ""}`, () =>
    ride?.route_id ? api<RouteDetail>(`/api/routes/${ride.route_id}`) : Promise.resolve(null),
  );
  const real = route.data?.real ? route.data.id : "";
  const scenery = useResource(`ride-scenery:${real}`, () => (real ? api<Scenery>(`/api/routes/${real}/scenery`) : Promise.resolve(null)));
  const camera = profile.preferred_camera;
  const toggleCamera = () => onCamera(camera === "first" ? "third" : "first");
  const act = (action: "pause" | "resume") => api(`/api/ride/${action}`, "POST").catch(report);
  const togglePause = () => ride && act(ride.state === "running" ? "pause" : "resume");

  useKeys((event) => {
    if (event.repeat || event.target instanceof HTMLInputElement) return;
    if (event.code === "Space" && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      void togglePause();
    }
    if (event.key.toLowerCase() === "c") toggleCamera();
  });

  async function finish() {
    try {
      const activity = await api<Activity>("/api/ride/finish", "POST");
      activity.progress?.messages.forEach((message) => live.notify("info", message));
      router.go(`/activities/${activity.id}`);
    } catch (error) {
      report(error);
    }
  }

  async function discard() {
    if (!window.confirm(t.ride.confirmDiscard)) return;
    await api("/api/ride/discard", "POST").catch(report);
    router.go("/");
  }

  if (!ride || ride.state === "idle")
    return (
      <main className="ride empty">
        <p>{t.ride.none}</p>
        <button className="primary" onClick={() => router.go("/free-ride")}>{t.ride.choose}</button>
      </main>
    );

  const length = route.data?.length_m;
  return (
    <main className={route.data ? "ride with-course" : "ride"}>
      {route.data && (!route.data.real || scenery.data) ? <Scene route={route.data} scenery={scenery.data ?? null} profile={profile} camera={camera} /> : <Loading error={route.error ?? scenery.error} />}
      <Hud live={ride} />
      {route.data && <Course route={route.data} position={ride.position ?? 0} />}
      <WorkoutPanel telemetry={ride} />
      {ride.finished && !ending && (
        <div className="finish-notice card" role="status">
          <h2>{t.ride.finishReached}</h2>
          <p>{t.ride.finishReachedText}</p>
          <button className="primary" onClick={finish}>{t.save_and_finish}</button>
        </div>
      )}
      {!online && <p className="scene-problem">{t.ride.disconnected}</p>}
      <footer className="ride-bar">
        <div className="grow">
          {route.data && length && (
            <>
              <span className="muted">{route.data.name}{ride.simulated && ` · ${t.ride.simulation}`}{ride.erg && " · ERG"}</span>
              {!!route.data.attribution?.length && <span className="muted credit">{route.data.attribution.join(" · ")}</span>}
              <ProfileLine values={route.data.profile} marker={(ride.position ?? 0) / length} />
            </>
          )}
          <DemoBanner compact />
        </div>
        {ride.simulated && <SimControl />}
        <FullscreenButton riding />
        <button onClick={toggleCamera} title={t.ride.cameraKey}>{camera === "first" ? t.camera.third : t.camera.first}</button>
        <button className="primary" onClick={togglePause} title={t.ride.pauseKey}>{ride.state === "running" ? t.pause : t.resume}</button>
        <button onClick={() => setEnding(true)}>{t.ride.finish}</button>
      </footer>
      {(ride.state === "paused" || ending) && (
        <div className="overlay">
          <div className="card dialog">
            <h2>{ending ? t.ride.finishQuestion : t.pause}</h2>
            {ride.pause_reason && t.ride.reasons[ride.pause_reason] && <p>{t.ride.reasons[ride.pause_reason]}</p>}
            <p>{clock(ride.elapsed_time)} · {distance(ride.distance, 2)} {distanceUnit()} · Ø {number(ride.average_power)} W</p>
            <div className="row">
              <button className="primary" onClick={() => (ending ? setEnding(false) : act("resume"))}>{ending ? t.ride.keepRiding : t.resume}</button>
              <button onClick={finish}>{t.save_and_finish}</button>
              <button className="danger" onClick={discard}>{t.discard}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
