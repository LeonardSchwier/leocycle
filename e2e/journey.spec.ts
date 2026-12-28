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
  await page.getByLabel("Body weight (kg)").fill("75");
  await page.getByLabel("Bike weight (kg)").fill("8");
  await page.getByLabel("FTP (watts, optional)").fill("250");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("full screen follows browser exits and survives navigation", async () => {
  await nav("Full screen").click();
  await expect(nav("Exit full screen")).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  await nav("Devices").click();
  await expect(nav("Exit full screen")).toBeVisible();
  await page.evaluate(() => document.exitFullscreen());
  await expect(nav("Full screen")).toBeVisible();
});

test("all three sensors connect", async () => {
  await nav("Devices").click();
  await page.getByRole("button", { name: "Connect all simulated" }).click();
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Search for devices" }).click();
  await expect(page.getByText(/^✓ Connected as .+$/)).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^Connect as .+$/ })).toHaveCount(0);
});

test("a free ride shows live values, switches camera, pauses and ends as a FIT file", async () => {
  await nav("Free Ride").click();
  await page.getByRole("button", { name: "Start Free Ride" }).click();
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(metric("Power")).toHaveText(/^\d+$/);
  await expect(metric("Heart rate")).toHaveText(/^\d+$/);
  await expect(metric("Distance")).not.toHaveText("0.00");

  await page.keyboard.press("f");
  await page.getByRole("button", { name: "Exit full screen" }).press("Space");
  await expect(page.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();

  const powerBox = page.locator(".metric.power");
  await page.getByRole("slider").fill("90");
  await expect(metric("Power")).toHaveText(/^\d\d$/);
  const narrow = (await powerBox.boundingBox())?.width;
  await page.getByRole("slider").fill("300");
  await expect(metric("Power")).toHaveText(/^\d{3}$/);
  expect((await powerBox.boundingBox())?.width).toBeCloseTo(narrow ?? 0, 0);
  await expect(page.locator(".scene")).toHaveAttribute("data-fps", /\d+/);

  await page.getByRole("button", { name: "First Person" }).click();
  await expect(page.getByRole("button", { name: "Third Person" })).toBeVisible();

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pause" })).toBeVisible();
  const frozen = await metric("Distance").textContent();
  await expect(metric("Speed")).toHaveText("0.0");
  await expect(metric("Distance")).toHaveText(frozen!);
  await page.locator(".dialog").getByRole("button", { name: "Resume" }).click();

  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByRole("button", { name: "Export FIT" })).toBeVisible();
  await page.getByRole("group", { name: "Power" }).hover();
  await expect(page.locator(".chart-label").first()).toHaveText(/^\d+ W · \d+:\d\d$/);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export FIT" }).click()]);
  const file = readFileSync(await download.path());
  expect(file.subarray(8, 12).toString()).toBe(".FIT");
});

test("a running ride survives a page reload", async () => {
  await nav("Free Ride").click();
  await page.getByRole("button", { name: "Start Free Ride" }).click();
  await expect(metric("Time")).not.toHaveText("00:00:00");
  await page.reload();
  await expect(metric("Time")).not.toHaveText("00:00:00");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("a workout can be built, imported and ridden in ERG mode", async () => {
  await nav("Workouts").click();
  await page.getByRole("button", { name: "New workout" }).click();
  await page.getByLabel("Name").fill("E2E intervals");
  await page.getByRole("button", { name: "+ Interval block" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "E2E intervals" })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "import.zwo",
    mimeType: "application/xml",
    buffer: Buffer.from('<workout_file><name>Imported</name><workout><SteadyState Duration="600" Power="0.8"/></workout></workout_file>'),
  });
  const imported = page.locator("article").filter({ hasText: "Imported" });
  await imported.getByRole("button", { name: "Start" }).click();
  await expect(page.locator(".workout-panel")).toContainText("Step 1 of 1");
  await expect(page.locator(".workout-panel")).toContainText("200");
  await expect(page.locator(".workout-panel")).toContainText("On target");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByRole("heading", { name: /Imported/ })).toBeVisible();
});

test("a simulated ramp test explains why it gives no FTP suggestion and a manual FTP change is listed", async () => {
  await nav("Workouts").click();
  await page.locator("article").filter({ hasText: "Ramp Test" }).getByRole("button", { name: "Start" }).click();
  await expect(page.locator(".workout-panel")).toContainText("Step 1");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByRole("heading", { name: "No FTP suggestion" })).toBeVisible();
  await expect(page.getByText(/Rides with simulated sensors give no FTP suggestion/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Use as my FTP" })).toHaveCount(0);

  await nav("Settings").click();
  await page.getByLabel("FTP (watts, optional)").fill("255");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Profile saved.").first()).toBeVisible();
  await expect(page.locator(".ftp-history")).toContainText("250 W → 255 W");
});

test("speed and distance can be shown in miles", async () => {
  for (const [units, shown] of [["imperial", /\d mi ·/], ["metric", /\d km ·/]] as const) {
    await nav("Settings").click();
    await page.getByLabel("Units").selectOption(units);
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByText("Profile saved.").first()).toBeVisible();
    await nav("World").click();
    await expect(page.getByText(shown).first()).toBeVisible();
  }
});

test("level and achievements show on the dashboard only while switched on in the settings", async () => {
  const toggle = async (on: boolean) => {
    await nav("Settings").click();
    await page.getByLabel("Levels, achievements and personal bests").setChecked(on);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Profile saved.")).toBeVisible();
    await nav("Dashboard").click();
  };
  await nav("Dashboard").click();
  await expect(page.getByRole("heading", { name: "Level 1" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Achievements/ })).toHaveCount(0);
  await toggle(true);
  await expect(page.getByRole("heading", { name: "Level 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Achievements/ })).toBeVisible();
  await expect(page.getByText("Rides with simulated sensors earn no XP, achievements or personal bests.")).toBeVisible();
  await nav("World").click();
  await page.getByRole("button", { name: /Sa Calobra/ }).click();
  await expect(page.getByRole("heading", { name: "Personal bests" })).toBeVisible();
  await toggle(false);
  await expect(page.getByRole("heading", { name: "Level 1" })).toHaveCount(0);
  await nav("World").click();
  await page.getByRole("button", { name: /Sa Calobra/ }).click();
  await expect(page.getByRole("heading", { name: "Personal bests" })).toHaveCount(0);
});

test("every area opens without console errors", async () => {
  for (const area of ["Dashboard", "Activities", "World", "Settings"]) {
    await nav(area).click();
    await expect(page.locator(".page h1")).toBeVisible();
    await expect(page.locator(".garmin-icon")).toHaveCount(0);
  }
  await page.getByText("Garmin Connect (optional)").waitFor({ state: "attached" });
  expect(errors).toEqual([]);
});

test("the language can be switched to German and back, and is remembered", async () => {
  await nav("Settings").click();
  await page.getByLabel("Language").selectOption("de");
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();
  await page.reload();
  await nav("Welt").click();
  await expect(nav("Vollbild")).toBeVisible();
  await expect(page.getByRole("button", { name: "Free Ride starten" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Talrunde" })).toBeVisible();
  await nav("Einstellungen").click();
  await page.getByLabel("Sprache").selectOption("en");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("nothing is requested from outside this machine", async () => {
  const outside: string[] = [];
  page.on("request", (request) => !request.url().startsWith("http://127.0.0.1:3100") && !/^(data|blob):/.test(request.url()) && outside.push(request.url()));
  await page.goto("/world");
  await expect(page.getByRole("button", { name: "Start Free Ride" })).toBeVisible();
  expect(outside).toEqual([]);
});
