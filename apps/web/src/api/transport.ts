import type { LiveMessage } from "./types";

export interface LiveHandlers {
  onOpen: () => void;
  onMessage: (message: LiveMessage) => void;
  onClose: () => void;
}

export function send(path: string, init: RequestInit): Promise<Response> {
  return fetch(path, init);
}

export function openLive(token: string, handlers: LiveHandlers): void {
  const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`);
  socket.onopen = () => {
    socket.send(JSON.stringify({ token }));
    handlers.onOpen();
  };
  socket.onmessage = (event) => handlers.onMessage(JSON.parse(event.data) as LiveMessage);
  socket.onclose = handlers.onClose;
}
