import { useState } from "react";
import { api, session } from "../api/client";
import type { DeviceKind, DiscoveredDevice, KnownDevice } from "../api/types";
import { DEVICE_NAMES, Dot, Page, STATE_NAMES } from "../components/ui";
import { useLive, useResource } from "../hooks/effects";
import { report } from "../lib/store";

const KINDS: DeviceKind[] = ["trainer", "power_meter", "heart_rate"];

export function Devices() {
  const { devices } = useLive();
  const [found, setFound] = useState<DiscoveredDevice[] | null>(null);
  const [busy, setBusy] = useState("");
  const info = useResource("session", session);
  const known = useResource(`known:${KINDS.map((k) => devices?.[k].state).join()}`, () => api<{ devices: KnownDevice[] }>("/api/devices"));

  async function run(label: string, work: () => Promise<unknown>) {
    setBusy(label);
    try {
      await work();
    } catch (error) {
      report(error);
    }
    setBusy("");
    known.reload();
  }

  const connect = (id: string, kind: DeviceKind) => run(`${id}:${kind}`, () => api("/api/devices/connect", "POST", { device_id: id, kind }));
  const scan = () => run("scan", async () => setFound((await api<{ devices: DiscoveredDevice[] }>("/api/devices/scan", "POST", { seconds: 6 })).devices));
  const connectSimulated = () =>
    run("sim", async () => {
      for (const [id, kind] of [["sim:trainer", "trainer"], ["sim:power", "power_meter"], ["sim:heart", "heart_rate"]] as const)
        await api("/api/devices/connect", "POST", { device_id: id, kind });
    });

  return (
    <Page
      title="Geräte"
      actions={
        <>
          {info.data?.simulate && <button onClick={connectSimulated} disabled={!!busy}>Alle simulierten verbinden</button>}
          <button className="primary" onClick={scan} disabled={!!busy}>{busy === "scan" ? "Suche läuft …" : "Geräte suchen"}</button>
        </>
      }
    >
      {info.data?.simulate && <p className="banner">Simulationsmodus: Es werden keine echten Bluetooth-Geräte verwendet.</p>}
      <div className="grid">
        {devices &&
          KINDS.map((kind) => {
            const status = devices[kind];
            const remembered = known.data?.devices.find((d) => d.device_type === kind);
            return (
              <article key={kind} className="card">
                <h2><Dot state={status.state} /> {DEVICE_NAMES[kind]}</h2>
                <p>{status.name ?? remembered?.name ?? "Kein Gerät gewählt"}</p>
                <p className="muted">{STATE_NAMES[status.state]}</p>
                {status.capabilities && status.state === "connected" && (
                  <p className="muted">
                    Steuerung: {[status.capabilities.simulation && "Steigung", status.capabilities.target_power && "Zielleistung", status.capabilities.resistance && "Widerstand"].filter(Boolean).join(", ") || "keine"}
                  </p>
                )}
                {status.last_error && <p className="error-text">{status.last_error}</p>}
                <div className="row">
                  {status.state !== "disconnected" && (
                    <button onClick={() => run(kind, () => api("/api/devices/disconnect", "POST", { kind }))}>Trennen</button>
                  )}
                  {status.state !== "connected" && remembered && (
                    <button onClick={() => connect(remembered.bluetooth_identifier, kind)} disabled={!!busy}>Neu verbinden</button>
                  )}
                  {remembered && (
                    <button onClick={() => run(kind, () => api(`/api/devices/${encodeURIComponent(remembered.bluetooth_identifier)}`, "DELETE"))}>
                      Vergessen
                    </button>
                  )}
                </div>
              </article>
            );
          })}
      </div>
      {found && (
        <section className="card">
          <h2>Gefundene Geräte</h2>
          {!found.length && <p className="muted">Nichts gefunden. Sensoren aufwecken (Kurbel drehen, Gurt anlegen) und andere Apps trennen.</p>}
          {found.map((d) => (
            <div key={d.id} className="row found">
              <strong>{d.name}</strong>
              <span className="muted grow">{d.rssi !== null && `${d.rssi} dBm`}</span>
              {d.kinds.map((kind) =>
                devices?.[kind].state === "connected" && devices[kind].device_id === d.id ? (
                  <span key={kind} className="connected">✓ Als {DEVICE_NAMES[kind]} verbunden</span>
                ) : (
                  <button key={kind} onClick={() => connect(d.id, kind)} disabled={!!busy}>
                    {busy === `${d.id}:${kind}` ? "Verbindet …" : `Als ${DEVICE_NAMES[kind]} verbinden`}
                  </button>
                ),
              )}
            </div>
          ))}
        </section>
      )}
    </Page>
  );
}
