import { useState } from "react";
import { api } from "../api/client";
import type { RouteDetail, RouteSummary } from "../api/types";
import { ClimbBests } from "../components/Progress";
import { Loading, Page, ProfileLine } from "../components/ui";
import { useResource } from "../hooks/effects";
import { demo } from "../lib/base";
import { distance, distanceUnit, number } from "../lib/format";
import { router } from "../lib/router";
import { report } from "../lib/store";
import { t } from "../i18n";

interface Listing {
  regions: { id: string; name: string; description: string }[];
  routes: RouteSummary[];
}

export async function startRide(body: { route_id: string; start_m?: number; workout_id?: string; erg?: boolean }) {
  try {
    await api("/api/ride/start", "POST", body);
    router.go("/ride");
  } catch (error) {
    report(error);
  }
}

function MapView({ route }: { route: RouteDetail }) {
  const minX = Math.min(...route.x);
  const minZ = Math.min(...route.z);
  const size = Math.max(Math.max(...route.x) - minX, Math.max(...route.z) - minZ);
  const points = route.x.map((x, i) => `${x - minX},${route.z[i] - minZ}`).filter((_, i) => i % 4 === 0);
  const oneWay = route.kind === "one_way";
  const last = route.x.length - 1;
  const label = { fontSize: size * 0.045 };
  return (
    <svg className="map" viewBox={`${-size * 0.05} ${-size * 0.05} ${size * 1.1} ${size * 1.1}`} role="img" aria-label={t.routes.map(route.name)}>
      {oneWay ? <polyline points={[...points, `${route.x[last] - minX},${route.z[last] - minZ}`].join(" ")} /> : <polygon points={points.join(" ")} />}
      <circle cx={route.x[0] - minX} cy={route.z[0] - minZ} r={size * 0.018} />
      {oneWay && (
        <>
          <circle className="finish" cx={route.x[last] - minX} cy={route.z[last] - minZ} r={size * 0.018} />
          <text x={route.x[0] - minX + size * 0.03} y={route.z[0] - minZ - size * 0.02} style={label}>{t.routes.startLabel}</text>
          <text x={route.x[last] - minX + size * 0.03} y={route.z[last] - minZ - size * 0.02} style={label}>{t.routes.finishLabel}</text>
        </>
      )}
    </svg>
  );
}

function RouteDetails({ route }: { route: RouteSummary }) {
  const [start, setStart] = useState(0);
  const { data, error } = useResource(`route:${route.id}`, () => api<RouteDetail>(`/api/routes/${route.id}`));
  return (
    <section className="card grow">
      <h2>{route.name}</h2>
      <p className="muted">{route.description}</p>
      <p>
        <strong>{distance(route.length_m)} {distanceUnit()}</strong> · {number(route.ascent_m)} {t.routes.ascent} · {t.routes.max} {number(route.max_grade, 1)} %
      </p>
      {route.kind === "one_way" && <p className="muted">{t.routes.oneWay}</p>}
      <ProfileLine values={route.profile} height={90} marker={start / route.length_m} />
      {data ? <MapView route={data} /> : <Loading error={error} />}
      {data?.climbs && <ClimbBests climbs={data.climbs} />}
      {data?.attribution?.map((line) => <p key={line} className="muted">{line}</p>)}
      <div className="row end">
        <label>
          {t.routes.start}
          <select value={start} onChange={(e) => setStart(Number(e.target.value))}>
            {route.start_points.map((p) => <option key={p.name} value={p.distance_m}>{p.name}</option>)}
          </select>
        </label>
        <button className="primary" onClick={() => startRide({ route_id: route.id, start_m: start })}>
          {t.routes.startFreeRide}
        </button>
      </div>
    </section>
  );
}

function Generator({ onGenerate }: { onGenerate: (route: RouteSummary) => void }) {
  const [seed, setSeed] = useState(42);
  const [length, setLength] = useState(15);
  const [hills, setHills] = useState(1);
  async function generate() {
    try {
      onGenerate(await api<RouteDetail>(`/api/routes/gen-${seed}-${length}-${hills}`));
    } catch (error) {
      report(error);
    }
  }
  return (
    <div className="card form">
      <h2>{t.routes.random}</h2>
      <label>Seed<input type="number" min={0} max={999999999} value={seed} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value))))} /></label>
      <label>{t.routes.length}<input type="number" min={3} max={60} value={length} onChange={(e) => setLength(Math.floor(Number(e.target.value)))} /></label>
      <label>
        {t.routes.hills}
        <select value={hills} onChange={(e) => setHills(Number(e.target.value))}>
          <option value={0}>{t.routes.flat}</option>
          <option value={1}>{t.routes.hilly}</option>
          <option value={2}>{t.routes.mountains}</option>
        </select>
      </label>
      <button onClick={generate}>{t.routes.generate}</button>
    </div>
  );
}

export function RoutesPage({ title }: { title: string }) {
  const { data, error } = useResource("routes", () => api<Listing>("/api/routes"));
  const [generated, setGenerated] = useState<RouteSummary | null>(null);
  const [selected, setSelected] = useState("talrunde");
  if (!data) return <Page title={title}><Loading error={error} /></Page>;
  const routes = generated ? [...data.routes, generated] : data.routes;
  const route = routes.find((r) => r.id === selected) ?? routes[0];
  const region = data.regions.find((r) => r.id === route.region) ?? data.regions[0];
  return (
    <Page title={title}>
      <p className="muted">
        {t.routes.region} <strong>{region.name}</strong>: {region.description}
      </p>
      <div className="columns">
        <div className="side">
          {routes.map((r) => (
            <button key={r.id} className={`card pick${r.id === route.id ? " selected" : ""}`} onClick={() => setSelected(r.id)}>
              <strong>{r.name}</strong>
              <span className="muted">{distance(r.length_m)} {distanceUnit()} · {number(r.ascent_m)} {t.routes.ascent}</span>
              <ProfileLine values={r.profile} height={28} />
            </button>
          ))}
          {demo ? <p className="muted">{t.demo.randomRoute}</p> : <Generator onGenerate={(made) => (setGenerated(made), setSelected(made.id))} />}
        </div>
        <RouteDetails key={route.id} route={route} />
      </div>
    </Page>
  );
}
