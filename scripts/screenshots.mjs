import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "assets/screenshots");
const BASE = "http://127.0.0.1:3200";
const data = fs.mkdtempSync(path.join(os.tmpdir(), "leocycle-shots-"));

execFileSync("uv", ["run", "python", "scripts/seed_demo.py", data], { cwd: ROOT, stdio: "inherit" });
const server = spawn(path.join(ROOT, ".venv/bin/leocycle"), ["serve", "--simulate", "--port", "3200", "--data-dir", data], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: process.env.SCREENSHOT_GPU ? ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: BASE, colorScheme: "light" });
  const page = await context.newPage();
  await expect(async () => void (await page.goto("/"))).toPass({ timeout: 20_000 });
  const { token } = await (await page.request.get("/api/session")).json();
  const post = (url, body) => page.request.post(url, { headers: { "x-leocycle-token": token }, data: body });
  for (const [device_id, kind] of [["sim:trainer", "trainer"], ["sim:power", "power_meter"], ["sim:heart", "heart_rate"]])
    await post("/api/devices/connect", { device_id, kind });
  fs.mkdirSync(OUT, { recursive: true });

  const both = async (name, url, ready) => {
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.goto(url);
      await ready();
      await page.screenshot({ path: path.join(OUT, `${name}-${colorScheme}.png`) });
    }
  };
  await page.route("**/api/profile", (route) => route.fulfill({ json: { profile: null, workout_ftp_watts: null } }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator(".hero-scene canvas")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(OUT, "welcome.jpg"), quality: 90 });
  await page.unroute("**/api/profile");
  await both("dashboard", "/", () => expect(page.getByText("Recent activities")).toBeVisible());
  await both("workouts", "/workouts", () => expect(page.getByRole("heading", { name: "Sweet Spot 3×12" })).toBeVisible());
  await both("world", "/world", () => expect(page.locator(".map")).toBeVisible());
  const { activities } = await (await page.request.get("/api/activities", { headers: { "x-leocycle-token": token } })).json();
  await both("activity", `/activities/${activities[0].id}`, () => expect(page.locator(".chart").first()).toBeVisible());

  const ride = async (name, body, camera) => {
    await page.request.put("/api/profile/camera", { headers: { "x-leocycle-token": token }, data: { preferred_camera: camera } });
    await post("/api/ride/start", body);
    await page.goto("/ride");
    await expect(page.locator(".scene")).toHaveAttribute("data-fps", /\d+/, { timeout: 60_000 });
    const time = page.locator(".metric").filter({ has: page.getByText("Time", { exact: true }) }).locator(".metric-value");
    await expect(time).toHaveText(/00:00:(2\d|3\d|4\d)/, { timeout: 90_000 });
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), quality: 90 });
    await post("/api/ride/discard", {});
  };
  await ride("ride-third", { route_id: "muenchen-starnberg", start_m: 12000 }, "third");
  await ride("ride-first", { route_id: "sa-calobra", start_m: 300 }, "first");
  await ride("ride-mallorca", { route_id: "esporles", start_m: 100 }, "third");
  await ride("ride-berlin", { route_id: "berlin-mitte", start_m: 100 }, "third");
  await ride("ride-workout", { route_id: "erkner", start_m: 20000, workout_id: "builtin-sweetspot", erg: true }, "third");
} finally {
  await browser.close();
  server.kill();
  await once(server, "exit");
  fs.rmSync(data, { recursive: true, force: true });
}
console.log("screenshots written to assets/screenshots");
