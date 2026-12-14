import { expect, test, type Page } from "@playwright/test";

const ORIGIN = "http://127.0.0.1:4180";
const BASE = "/leocycle/";

const errors: string[] = [];
const outside: string[] = [];
const requested: string[] = [];
const failed: string[] = [];

test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("dialog", (dialog) => dialog.accept());
  page.on("response", (response) => response.status() >= 400 && failed.push(`${response.status()} ${response.url()}`));
  page.on("request", (request) => {
    requested.push(request.url());
    if (!request.url().startsWith(ORIGIN) && !/^(data|blob):/.test(request.url())) outside.push(request.url());
  });
});

test.afterAll(async () => page.close());

const metric = (label: string) => page.locator(".metric").filter({ has: page.getByText(label, { exact: true }) }).locator(".metric-value").first();
const nav = (name: string) => page.locator("nav").getByRole("button", { name, exact: true });
const banner = () => page.getByRole("note").filter({ hasText: "Demo in your browser with simulated sensors" });

test("the first page shows the demo banner and asks for the rider values", async () => {
  await page.goto(BASE);
  await expect(banner()).toBeVisible();
  await expect(banner()).toContainText("Install leocycle to ride with your trainer.");
  await expect(banner().getByRole("link", { name: "leocycle on GitHub" })).toHaveAttribute("href", "https://github.com/LeonardSchwier/leocycle");
  await expect(page.getByLabel("Body weight (kg)")).toHaveValue("75");
  await expect(page.getByLabel("Bike weight (kg)")).toHaveValue("7");
  await page.getByLabel("FTP (watts, optional)").fill("250");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(banner()).toBeVisible();
  await expect(banner()).toBeInViewport();
});

test("a free ride on a real route shows live values and the map credits", async () => {
  await nav("World").click();
  await page.getByRole("button", { name: /Sa Calobra/ }).click();
  await expect(page.getByText(/OpenStreetMap/).first()).toBeVisible();
  await page.getByRole("button", { name: "Start Free Ride" }).click();
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(metric("Power")).toHaveText(/^\d+$/);
  await expect(metric("Heart rate")).toHaveText(/^\d+$/);
  await expect(metric("Distance")).not.toHaveText("0.00");
  await expect(page.locator(".credit").filter({ hasText: /OpenStreetMap/ })).toBeVisible();
  await expect(page.getByRole("note")).toContainText("simulated sensors");
  await page.getByRole("slider").fill("300");
  await expect(metric("Power")).toHaveText(/^\d{3}$/);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByText("FIT export is not available in the demo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export FIT" })).toHaveCount(0);
});

test("the simulated sensors are connected from the start and can be disconnected and connected again", async () => {
  await nav("Devices").click();
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Disconnect" }).first().click();
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Connect all simulated" }).click();
  await expect(page.getByText("Connected", { exact: true })).toHaveCount(3);
});

test("the banner shows on every page", async () => {
  for (const area of ["Dashboard", "Free Ride", "Workouts", "Activities", "World", "Devices", "Settings"]) {
    await nav(area).click();
    await expect(banner()).toBeInViewport();
  }
});

test("settings show the FTP history and the level card can be switched on", async () => {
  await nav("Settings").click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last FTP changes" })).toBeVisible();
  await expect(page.locator(".ftp-history li")).toHaveCount(1);
  await expect(page.locator(".ftp-history li")).toContainText("set by hand");
  await nav("Dashboard").click();
  await expect(page.getByLabel("Level", { exact: true })).toHaveCount(0);
  await nav("Settings").click();
  await page.getByLabel("Levels, achievements and personal bests").check();
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText("Profile saved.").first()).toBeVisible();
  await nav("Dashboard").click();
  await expect(page.getByLabel("Level", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Level 1" })).toBeVisible();
  await nav("Settings").click();
  await page.getByLabel("Levels, achievements and personal bests").uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await nav("Dashboard").click();
  await expect(page.getByLabel("Level", { exact: true })).toHaveCount(0);
});

test("rides and settings survive a reload and deep links work", async () => {
  await page.goto(`${BASE}activities`);
  await expect(page.getByRole("heading", { name: "Activities" })).toBeVisible();
  await expect(page.getByText(/Sa Calobra.*Simulation/)).toBeVisible();
  await nav("Workouts").click();
  await expect(page.getByRole("heading", { name: "Easy Recovery 30" })).toBeVisible();
  await expect(page.getByText("Importing workout files is not available in the demo.")).toBeVisible();
  await nav("Settings").click();
  await expect(page.getByText("Garmin Connect is not available in the demo.")).toBeVisible();
  await nav("World").click();
  await expect(page.getByText("Random routes are not available in the demo.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Map data licence" }).first()).toHaveAttribute("href", `${BASE}data/LICENSE.md`);
});

test("the German language works", async () => {
  await nav("Settings").click();
  await page.getByLabel("Language").selectOption("de");
  await expect(page.getByRole("note")).toContainText("Demo im Browser mit simulierten Sensoren");
  await page.getByLabel("Sprache").selectOption("en");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("the licence text is reachable and no request left this origin", async () => {
  const response = await page.request.get(`${ORIGIN}${BASE}data/LICENSE.md`);
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain("Open Database License");
  expect(requested.some((url) => url.includes("/api/"))).toBe(false);
  expect(outside).toEqual([]);
  expect(failed).toEqual([`404 ${ORIGIN}${BASE}activities`]);
  expect(errors.filter((message) => !message.includes("status of 404"))).toEqual([]);
});
