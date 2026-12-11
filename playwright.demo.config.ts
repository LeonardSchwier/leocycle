import { defineConfig } from "@playwright/test";

const port = 4180;

export default defineConfig({
  testDir: "e2e-demo",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1280, height: 800 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `python3 scripts/serve_demo.py --port ${port}`,
    url: `http://127.0.0.1:${port}/leocycle/`,
    reuseExistingServer: false,
  },
});
