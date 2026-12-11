import type * as real from "../api/transport";
import { every } from "../lib/scheduler";
import { FakeBackend } from "./backend";
import { fetchedData } from "./data";
import { seededNoise } from "./engine";
import { DemoError } from "./errors";
import { browserStorage } from "./storage";

const PHYSICS_HZ = 30;
const HUD_HZ = 8;

let instance: FakeBackend | null = null;

function backend(): FakeBackend {
  if (instance) return instance;
  const clock = { now: () => performance.now() / 1000, wall: () => Date.now() / 1000 };
  const created = new FakeBackend({ data: fetchedData(), storage: browserStorage(), clock, noise: seededNoise(1) });
  let previous = clock.now();
  every(1000 / PHYSICS_HZ, () => {
    const now = clock.now();
    created.tick(now - previous);
    previous = now;
  });
  every(1000 / HUD_HZ, () => created.publishTelemetry());
  created.connectSimulated();
  instance = created;
  return created;
}

function reply(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

export const send: typeof real.send = async (path, init) => {
  const raw = init.body;
  const body = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  try {
    return reply(200, await backend().handle(path, init.method ?? "GET", body));
  } catch (error) {
    if (error instanceof DemoError) return reply(error.status, { error: { code: "demo", message: error.message } });
    throw error;
  }
};

export const openLive: typeof real.openLive = (_token, handlers) => {
  const live = backend();
  handlers.onOpen();
  live.initialMessages().forEach(handlers.onMessage);
  live.subscribe(handlers.onMessage);
};
