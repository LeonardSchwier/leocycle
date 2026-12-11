import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const errors: string[] = [];

test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("dialog", (dialog) => dialog.accept());
});

test.afterAll(async () => page.close());

const metric = (label: string) => page.locator(".metric").filter({ has: page.getByText(label, { exact: true }) }).locator(".metric-value").first();
const nav = (name: string) => page.locator("nav").getByRole("button", { name, exact: true });

test("first start asks for the rider values and then shows the dashboard", async () => {
  await page.goto("/");
  await page.getByLabel("Körpergewicht (kg)").fill("75");
  await page.getByLabel("Fahrradgewicht (kg)").fill("8");
  await page.getByLabel("FTP (Watt, optional)").fill("250");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("all three sensors connect", async () => {
  await nav("Geräte").click();
  await page.getByRole("button", { name: "Alle simulierten verbinden" }).click();
  await expect(page.getByText("Verbunden", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Geräte suchen" }).click();
  await expect(page.getByText(/^✓ Als .+ verbunden$/)).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^Als .+ verbinden$/ })).toHaveCount(0);
});

test("a free ride shows live values, switches camera, pauses and ends as a FIT file", async () => {
  await nav("Free Ride").click();
  await page.getByRole("button", { name: "Free Ride starten" }).click();
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(metric("Leistung")).toHaveText(/^\d+$/);
  await expect(metric("Puls")).toHaveText(/^\d+$/);
  await expect(metric("Distanz")).not.toHaveText("0,00");

  const powerBox = page.locator(".metric.power");
  await page.getByRole("slider").fill("90");
  await expect(metric("Leistung")).toHaveText(/^\d\d$/);
  const narrow = (await powerBox.boundingBox())?.width;
  await page.getByRole("slider").fill("300");
  await expect(metric("Leistung")).toHaveText(/^\d{3}$/);
  expect((await powerBox.boundingBox())?.width).toBeCloseTo(narrow ?? 0, 0);
  await expect(page.locator(".scene")).toHaveAttribute("data-fps", /\d+/);

  await page.getByRole("button", { name: "First Person" }).click();
  await expect(page.getByRole("button", { name: "Third Person" })).toBeVisible();

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pause" })).toBeVisible();
  const frozen = await metric("Distanz").textContent();
  await expect(metric("Tempo")).toHaveText("0,0");
  await expect(metric("Distanz")).toHaveText(frozen!);
  await page.locator(".dialog").getByRole("button", { name: "Fortsetzen" }).click();

  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Speichern & beenden" }).click();
  await expect(page.getByRole("button", { name: "FIT exportieren" })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "FIT exportieren" }).click()]);
  const file = readFileSync(await download.path());
  expect(file.subarray(8, 12).toString()).toBe(".FIT");
});

test("a running ride survives a page reload", async () => {
  await nav("Free Ride").click();
  await page.getByRole("button", { name: "Free Ride starten" }).click();
  await expect(metric("Zeit")).not.toHaveText("00:00:00");
  await page.reload();
  await expect(metric("Zeit")).not.toHaveText("00:00:00");
  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("a workout can be built, imported and ridden in ERG mode", async () => {
  await nav("Workouts").click();
  await page.getByRole("button", { name: "Neues Workout" }).click();
  await page.getByLabel("Name").fill("E2E Intervalle");
  await page.getByRole("button", { name: "+ Intervallblock" }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: "E2E Intervalle" })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "import.zwo",
    mimeType: "application/xml",
    buffer: Buffer.from('<workout_file><name>Importiert</name><workout><SteadyState Duration="600" Power="0.8"/></workout></workout_file>'),
  });
  const imported = page.locator("article").filter({ hasText: "Importiert" });
  await imported.getByRole("button", { name: "Starten" }).click();
  await expect(page.locator(".workout-panel")).toContainText("Schritt 1 von 1");
  await expect(page.locator(".workout-panel")).toContainText("200");
  await expect(page.locator(".workout-panel")).toContainText("Im Zielbereich");
  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Speichern & beenden" }).click();
  await expect(page.getByRole("heading", { name: /Importiert/ })).toBeVisible();
});

test("every area opens without console errors", async () => {
  for (const area of ["Dashboard", "Aktivitäten", "Welt", "Einstellungen"]) {
    await nav(area).click();
    await expect(page.locator(".page h1")).toBeVisible();
  }
  await page.getByText("Garmin Connect (optional)").waitFor({ state: "attached" });
  expect(errors).toEqual([]);
});

test("nothing is requested from outside this machine", async () => {
  const outside: string[] = [];
  page.on("request", (request) => !request.url().startsWith("http://127.0.0.1:3100") && !/^(data|blob):/.test(request.url()) && outside.push(request.url()));
  await page.goto("/world");
  await expect(page.getByRole("button", { name: "Free Ride starten" })).toBeVisible();
  expect(outside).toEqual([]);
});
