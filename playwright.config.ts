import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const data = process.env.LEOCYCLE_E2E_DATA ?? mkdtempSync(join(tmpdir(), "leocycle-e2e-"));
process.env.LEOCYCLE_E2E_DATA = data;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:3100",
    viewport: { width: 1280, height: 800 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `uv run leocycle serve --simulate --port 3100 --data-dir ${data}`,
    url: "http://127.0.0.1:3100/api/health",
    reuseExistingServer: false,
  },
});
