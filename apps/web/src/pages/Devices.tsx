import { useState } from "react";
import { api, session } from "../api/client";
import type { DeviceKind, DiscoveredDevice, KnownDevice } from "../api/types";
import { Dot, Page } from "../components/ui";
import { useLive, useResource } from "../hooks/effects";
import { deviceName } from "../lib/format";
import { report } from "../lib/store";
import { t } from "../i18n";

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
      title={t.deviceList.title}
      actions={
        <>
          {info.data?.simulate && <button onClick={connectSimulated} disabled={!!busy}>{t.deviceList.connectSimulated}</button>}
          <button className="primary" onClick={scan} disabled={!!busy}>{busy === "scan" ? t.deviceList.scanning : t.deviceList.scan}</button>
        </>
      }
    >
      {info.data?.simulate && <p className="banner">{t.deviceList.simulationBanner}</p>}
      <div className="grid">
        {devices &&
          KINDS.map((kind) => {
            const status = devices[kind];
            const remembered = known.data?.devices.find((d) => d.device_type === kind);
            return (
              <article key={kind} className="card">
                <h2><Dot state={status.state} /> {t.devices[kind]}</h2>
                <p>{deviceName(status.device_id, status.name) ?? deviceName(remembered?.bluetooth_identifier, remembered?.name) ?? t.deviceList.none}</p>
                <p className="muted">{t.states[status.state]}</p>
                {status.capabilities && status.state === "connected" && (
                  <p className="muted">
                    {t.deviceList.control}: {[status.capabilities.simulation && t.deviceList.gradient, status.capabilities.target_power && t.deviceList.targetPower, status.capabilities.resistance && t.deviceList.resistance].filter(Boolean).join(", ") || t.deviceList.nothing}
                  </p>
                )}
                {status.last_error && <p className="error-text">{status.last_error}</p>}
                <div className="row">
                  {status.state !== "disconnected" && (
                    <button onClick={() => run(kind, () => api("/api/devices/disconnect", "POST", { kind }))}>{t.deviceList.disconnect}</button>
                  )}
                  {status.state !== "connected" && remembered && (
                    <button onClick={() => connect(remembered.bluetooth_identifier, kind)} disabled={!!busy}>{t.deviceList.reconnect}</button>
                  )}
                  {remembered && (
                    <button onClick={() => run(kind, () => api(`/api/devices/${encodeURIComponent(remembered.bluetooth_identifier)}`, "DELETE"))}>
                      {t.deviceList.forget}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
      </div>
      {found && (
        <section className="card">
          <h2>{t.deviceList.found}</h2>
          {!found.length && <p className="muted">{t.deviceList.empty}</p>}
          {found.map((d) => (
            <div key={d.id} className="row found">
              <strong>{deviceName(d.id, d.name)}</strong>
              <span className="muted grow">{d.rssi !== null && `${d.rssi} dBm`}</span>
              {d.kinds.map((kind) =>
                devices?.[kind].state === "connected" && devices[kind].device_id === d.id ? (
                  <span key={kind} className="connected">{t.deviceList.connectedAs(t.devices[kind])}</span>
                ) : (
                  <button key={kind} onClick={() => connect(d.id, kind)} disabled={!!busy}>
                    {busy === `${d.id}:${kind}` ? t.states.connecting : t.deviceList.connectAs(t.devices[kind])}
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
