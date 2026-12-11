import { forgetSession, session } from "../api/client";
import type { Telemetry } from "../api/types";
import { after } from "./scheduler";
import { live } from "./store";

export async function connectLive(): Promise<void> {
  let token: string;
  try {
    token = (await session()).token;
  } catch {
    after(2000, connectLive);
    return;
  }
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
  socket.onopen = () => {
    socket.send(JSON.stringify({ token }));
    live.set({ online: true });
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "telemetry") live.set({ telemetry: message as Telemetry, receivedAt: performance.now() });
    else if (message.type === "device_status") live.set({ devices: message.devices });
    else if (message.type === "activity_state") {
      const previous = live.get().telemetry;
      const base: Telemetry = previous ?? {
        state: "idle", pause_reason: null, activity_id: null, route_id: null, erg: false, simulated: false,
        power: null, heart_rate: null, cadence: null, quality: { power: "unavailable", heart_rate: "unavailable", cadence: "unavailable" },
      };
      live.set({ telemetry: { ...base, state: message.state, pause_reason: message.pause_reason, activity_id: message.activity_id, route_id: message.route_id, erg: message.erg } });
    } else if (message.type === "warning") live.notify("warning", message.message);
    else if (message.type === "notice") live.notify("info", message.message);
    else if (message.type === "error") live.notify("error", message.message);
  };
  socket.onclose = () => {
    live.set({ online: false });
    forgetSession();
    after(1500, connectLive);
  };
}
