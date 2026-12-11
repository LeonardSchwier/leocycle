import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, expect } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 3210;
const { values } = parseArgs({
  options: {
    minutes: { type: "string", default: "30" },
    quality: { type: "string", default: "balanced" },
    route: { type: "string", default: "waldhuegel" },
    headed: { type: "boolean", default: false },
  },
});
const minutes = Number(values.minutes);
const data = fs.mkdtempSync(path.join(os.tmpdir(), "leocycle-measure-"));
const server = spawn(path.join(ROOT, ".venv/bin/leocycle"), ["serve", "--simulate", "--port", String(PORT), "--data-dir", data], { stdio: "ignore" });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: !values.headed,
  args: process.platform === "linux" ? ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] : [],
});

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const report = path.join(ROOT, "measurements", `${stamp}-${values.quality}.md`);
const write = (line) => {
  console.log(line);
  fs.appendFileSync(report, `${line}\n`);
};

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, baseURL: `http://127.0.0.1:${PORT}` });
  await expect(async () => void (await page.goto("/"))).toPass({ timeout: 20_000 });
  const { token } = await (await page.request.get("/api/session")).json();
  const send = (method, url, body) => page.request.fetch(url, { method, headers: { "x-leocycle-token": token }, data: body });
  await send("PUT", "/api/profile", { weight_kg: 75, bike_weight_kg: 8, graphics_quality: values.quality });
  for (const [device_id, kind] of [["sim:trainer", "trainer"], ["sim:power", "power_meter"], ["sim:heart", "heart_rate"]])
    await send("POST", "/api/devices/connect", { device_id, kind });
  await send("POST", "/api/ride/start", { route_id: values.route });
  await page.goto("/ride");
  const scene = page.locator(".scene");
  await expect(scene).toHaveAttribute("data-fps", /\d+/, { timeout: 60_000 });
  const cdp = await page.context().newCDPSession(page);
  const time = page.locator(".metric").filter({ has: page.getByText("Time", { exact: true }) }).locator(".metric-value");

  fs.mkdirSync(path.dirname(report), { recursive: true });
  write(`# ${minutes} minute simulated ride, ${values.quality} graphics`);
  write(`${os.type()} ${os.release()}, ${os.cpus()[0].model}, ${Math.round(os.totalmem() / 2 ** 30)} GB, ${values.headed ? "visible window" : "headless"}`);
  write("");
  write("| minute | fps | detail step | JS heap MB | backend MB |");
  write("|---|---|---|---|---|");
  for (let minute = 1; minute <= minutes; minute++) {
    const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}:`;
    await expect(time).toHaveText(new RegExp(`^${clock}`), { timeout: 120_000 });
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const resident = Number(execFileSync("ps", ["-o", "rss=", "-p", String(server.pid)]).toString()) / 1024;
    const detail = (await scene.getAttribute("data-detail")) ?? "0";
    write(`| ${minute} | ${await scene.getAttribute("data-fps")} | ${detail} | ${(usedSize / 2 ** 20).toFixed(0)} | ${resident.toFixed(0)} |`);
  }
  console.log(`written to ${path.relative(ROOT, report)}`);
} finally {
  await browser.close();
  server.kill();
}
