import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "assets/demo");
const BASE = "http://127.0.0.1:3220";
const SIZE = { width: 1280, height: 800 };
const data = fs.mkdtempSync(path.join(os.tmpdir(), "leocycle-demo-"));
const raw = fs.mkdtempSync(path.join(os.tmpdir(), "leocycle-video-"));

execFileSync("uv", ["run", "python", "scripts/seed_demo.py", data], { cwd: ROOT, stdio: "inherit" });
const server = spawn(path.join(ROOT, ".venv/bin/leocycle"), ["serve", "--simulate", "--port", "3220", "--data-dir", data], { cwd: ROOT, stdio: "ignore" });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] });

try {
  const setup = await browser.newContext({ baseURL: BASE });
  const api = setup.request;
  await expect(async () => void expect((await api.get("/api/health")).ok()).toBe(true)).toPass({ timeout: 20_000 });
  const { token } = await (await api.get("/api/session")).json();
  const send = (method, url, body) => api.fetch(url, { method, headers: { "x-leocycle-token": token }, data: body });
  for (const [device_id, kind] of [["sim:trainer", "trainer"], ["sim:power", "power_meter"], ["sim:heart", "heart_rate"]])
    await send("POST", "/api/devices/connect", { device_id, kind });

  const context = await browser.newContext({ baseURL: BASE, viewport: SIZE, colorScheme: "light", recordVideo: { dir: raw, size: SIZE } });
  const page = await context.newPage();
  const scene = page.locator(".scene");
  const time = page.locator(".metric").filter({ has: page.getByText("Time", { exact: true }) }).locator(".metric-value");
  const browse = async () => {
    for (const delta of [0, 160, -160, 1]) {
      await page.waitForTimeout(900);
      await page.mouse.wheel(0, delta);
    }
  };
  const until = (second) => expect(time).toHaveText(new RegExp(`00:00:${String(second).padStart(2, "0")}`), { timeout: 60_000 });
  const camera = (preferred_camera) => send("PUT", "/api/profile/camera", { preferred_camera });

  const ride = async (body, seconds, during) => {
    await send("POST", "/api/ride/start", body);
    await page.goto("/ride");
    await expect(scene).toHaveAttribute("data-fps", /\d+/, { timeout: 60_000 });
    if (during) await during();
    await until(seconds);
    await send("POST", "/api/ride/discard", {});
  };

  await camera("third");
  await ride({ route_id: "sa-calobra", start_m: 300 }, 12, async () => {
    await until(7);
    await page.getByRole("button", { name: "First Person" }).click();
  });
  await camera("third");
  await page.goto("/world");
  await expect(page.locator(".map")).toBeVisible();
  await browse();
  await ride({ route_id: "muenchen-starnberg", start_m: 12000 }, 8);
  await ride({ route_id: "berlin-mitte", start_m: 100 }, 8);
  await ride({ route_id: "esporles", start_m: 100 }, 8);
  await ride({ route_id: "erkner", start_m: 20000, workout_id: "builtin-sweetspot", erg: true }, 9);
  await page.goto("/workouts");
  await expect(page.getByRole("heading", { name: "Sweet Spot 3×12" })).toBeVisible();
  await browse();
  const { activities } = await (await send("GET", "/api/activities")).json();
  await page.goto(`/activities/${activities[0].id}`);
  await expect(page.locator(".chart").first()).toBeVisible();
  await browse();
  await page.goto("/");
  await expect(page.getByText("Recent activities")).toBeVisible();
  await browse();
  const video = page.video();
  await context.close();

  const source = await video.path();
  fs.mkdirSync(OUT, { recursive: true });
  const ffmpeg = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", source, ...args]);
  ffmpeg("-c:v", "libx264", "-crf", "28", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", path.join(OUT, "leocycle-demo.mp4"));
  ffmpeg("-vf", "fps=10,scale=760:-1:flags=lanczos", "-c:v", "libwebp_anim", "-q:v", "55", "-compression_level", "6", "-loop", "0", "-an", path.join(OUT, "leocycle-demo.webp"));
} finally {
  await browser.close();
  server.kill();
}
