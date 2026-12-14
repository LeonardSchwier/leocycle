import { beforeEach, describe, expect, it } from "vitest";
import type { Activity, FtpChange, LiveMessage, Progress, Telemetry, Workout, WorkoutStep } from "../../apps/web/src/api/types";
import { FakeBackend } from "../../apps/web/src/demo/backend";
import type { DemoData, Geometry, Listing } from "../../apps/web/src/demo/data";
import { DemoRoute } from "../../apps/web/src/demo/route";
import { memoryStorage, type KeyValue } from "../../apps/web/src/demo/storage";
import { present } from "../../apps/web/src/demo/workouts";

const COUNT = 400;
const LENGTH = 2000;

function geometry(): Geometry {
  const x: number[] = [];
  const y: number[] = [];
  const z: number[] = [];
  for (let i = 0; i < COUNT; i += 1) {
    const angle = (2 * Math.PI * i) / COUNT;
    x.push(300 * Math.cos(angle));
    z.push(300 * Math.sin(angle));
    y.push(100 + 8 * Math.sin(angle));
  }
  return { seed: 1, real: false, lane: 1.4, attribution: [], spacing_m: LENGTH / COUNT, x, y, z, biomes: [{ from_m: 0, kind: "meadow" }] };
}

const summary = {
  id: "loop", name: "Test Loop", region: "landtal", description: "A loop.", length_m: LENGTH, ascent_m: 16, max_grade: 3,
  start_points: [{ name: "Start", distance_m: 0 }], profile: Array.from({ length: 101 }, () => 100),
};

const oneWaySummary = { ...summary, id: "tour", kind: "one_way" as const };

const intervals: WorkoutStep[] = [
  { step_type: "steady", duration_seconds: 600, distance_meters: null, target_type: "watts", target_value: 150, target_value_end: null },
];

const builtin: Workout = present({ id: "builtin-test", name: "Built-in", description: "", source_format: "builtin", steps: intervals });

const ramp: Workout = present({ id: "builtin-ramp", name: "Ramp", description: "", source_format: "builtin", steps: intervals });

const emptyProgress: Progress = {
  xp: 0, level: 1, level_xp: 0, level_span: 100, rides: 0,
  rules: { xp_per_km: 10, xp_per_climbed_metre: 0.5, xp_per_workout: 50, min_ride_m: 500 },
  achievements: [{ id: "first", name: "First", description: "d", earned_at: null }],
  climbs: [
    { id: "here", route_id: "loop", name: "Here", start_m: 0, end_m: 100, best_seconds: null, achieved_at: null },
    { id: "there", route_id: "other", name: "There", start_m: 0, end_m: 100, best_seconds: null, achieved_at: null },
  ],
};

const data: DemoData = {
  listing: async (): Promise<Listing> => ({ regions: [{ id: "landtal", name: "Valley", description: "" }], routes: [summary, oneWaySummary] }),
  geometry: async () => geometry(),
  scenery: async () => {
    throw new Error("no scenery");
  },
  workouts: async () => ({ workouts: [builtin, ramp] }),
  progress: async () => emptyProgress,
};

const profile = { weight_kg: 75, bike_weight_kg: 8, ftp_watts: 250, max_hr: 190 };

let time = 0;
const clock = { now: () => time, wall: () => 1_700_000_000 + time };

function create(storage: KeyValue): FakeBackend {
  return new FakeBackend({ data, storage, clock, noise: () => 0.5 });
}

function run(backend: FakeBackend, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += 1 / 30) {
    time += 1 / 30;
    backend.tick(1 / 30);
  }
}

async function connectAll(backend: FakeBackend): Promise<void> {
  for (const [device_id, kind] of [["sim:trainer", "trainer"], ["sim:power", "power_meter"], ["sim:heart", "heart_rate"]])
    await backend.handle("/api/devices/connect", "POST", { device_id, kind });
}

let storage: KeyValue;
let backend: FakeBackend;

beforeEach(async () => {
  time = 0;
  storage = memoryStorage();
  backend = create(storage);
  await backend.handle("/api/profile", "PUT", profile);
});

describe("profile and language", () => {
  it("is kept in storage across instances", async () => {
    const again = create(storage);
    const stored = (await again.handle("/api/profile", "GET", undefined)) as { profile: typeof profile; workout_ftp_watts: number };
    expect(stored.profile).toMatchObject(profile);
    expect(stored.workout_ftp_watts).toBe(250);
  });

  it("rejects values the backend would reject", async () => {
    await expect(backend.handle("/api/profile", "PUT", { ...profile, weight_kg: 5 })).rejects.toThrow();
    await expect(backend.handle("/api/language", "PUT", { language: "fr" })).rejects.toThrow();
  });

  it("remembers the language and camera", async () => {
    await backend.handle("/api/language", "PUT", { language: "de" });
    await backend.handle("/api/profile/camera", "PUT", { preferred_camera: "first" });
    const again = create(storage);
    expect(await again.handle("/api/language", "GET", undefined)).toEqual({ language: "de" });
    expect(((await again.handle("/api/profile", "GET", undefined)) as { profile: { preferred_camera: string } }).profile.preferred_camera).toBe("first");
  });
});

describe("devices", () => {
  it("connect instantly and are reported to listeners", async () => {
    const seen: LiveMessage[] = [];
    backend.subscribe((message) => seen.push(message));
    await connectAll(backend);
    const status = backend.deviceStatus();
    expect(Object.values(status).map((s) => s.state)).toEqual(["connected", "connected", "connected"]);
    expect(status.trainer.simulated).toBe(true);
    expect(seen.filter((m) => m.type === "device_status")).toHaveLength(3);
    await backend.handle("/api/devices/disconnect", "POST", { kind: "trainer" });
    expect(backend.deviceStatus().trainer.state).toBe("disconnected");
  });

  it("only knows the simulated devices", async () => {
    const found = (await backend.handle("/api/devices/scan", "POST", { seconds: 6 })) as { devices: { id: string; simulated: boolean }[] };
    expect(found.devices.map((d) => d.id)).toEqual(["sim:trainer", "sim:power", "sim:heart"]);
    await expect(backend.handle("/api/devices/connect", "POST", { device_id: "aa:bb", kind: "trainer" })).rejects.toThrow();
  });
});

describe("ride lifecycle", () => {
  it("needs a profile and a power meter", async () => {
    await expect(backend.handle("/api/ride/start", "POST", { route_id: "loop" })).rejects.toThrow();
    await expect(create(memoryStorage()).handle("/api/ride/start", "POST", { route_id: "loop" })).rejects.toThrow();
  });

  it("starts, pushes live values, pauses, resumes and finishes", async () => {
    await connectAll(backend);
    const messages: LiveMessage[] = [];
    backend.subscribe((message) => messages.push(message));
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, 12);
    backend.publishTelemetry();
    const live = messages.filter((m): m is Extract<LiveMessage, { type: "telemetry" }> => m.type === "telemetry").at(-1)!;
    expect(live.state).toBe("running");
    expect(live.simulated).toBe(true);
    expect(live.power).toBeGreaterThan(100);
    expect(live.heart_rate).toBeGreaterThan(80);
    expect(live.speed).toBeGreaterThan(5);
    expect(live.distance).toBeGreaterThan(20);
    expect(live.elapsed_time).toBeCloseTo(12, 1);
    expect(live.quality.power).toBe("ok");
    expect(live.power_3s).not.toBeNull();
    expect(live.normalized_power).toBeNull();

    await backend.handle("/api/ride/pause", "POST", undefined);
    const paused = backend.telemetry();
    run(backend, 2);
    expect(backend.telemetry().distance).toBe(paused.distance);
    expect(backend.telemetry().speed).toBe(0);
    expect(backend.telemetry().state).toBe("paused");
    await backend.handle("/api/ride/resume", "POST", undefined);
    run(backend, 40);
    expect(backend.telemetry().distance).toBeGreaterThan(paused.distance!);

    const activity = (await backend.handle("/api/ride/finish", "POST", undefined)) as Activity;
    expect(activity.status).toBe("completed");
    expect(activity.name).toBe("Free Ride – Test Loop (Simulation)");
    expect(activity.simulated).toBe(true);
    expect(activity.fit_file_path).toBeNull();
    expect(activity.duration_seconds).toBeCloseTo(52, 0);
    expect(activity.average_power).toBeGreaterThan(100);
    expect(activity.normalized_power).not.toBeNull();
    expect(backend.telemetry().state).toBe("idle");
  });

  it("discard leaves nothing behind", async () => {
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, 5);
    await backend.handle("/api/ride/discard", "POST", undefined);
    expect(await backend.handle("/api/activities", "GET", undefined)).toEqual({ activities: [] });
    await expect(backend.handle("/api/ride/finish", "POST", undefined)).rejects.toThrow();
  });

  it("a second start is refused while one is running", async () => {
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    await expect(backend.handle("/api/ride/start", "POST", { route_id: "loop" })).rejects.toThrow();
  });

  it("the simulated power follows the slider and speed follows the physics", async () => {
    await connectAll(backend);
    await backend.handle("/api/sim/rider", "POST", { power: 300 });
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, 40);
    const strong = backend.telemetry();
    expect(strong.power_3s).toBeGreaterThan(280);
    await backend.handle("/api/sim/rider", "POST", { power: 100 });
    run(backend, 40);
    const weak = backend.telemetry();
    expect(weak.power_3s).toBeLessThan(150);
    expect(weak.speed).toBeLessThan(strong.speed!);
  });

  it("ERG rides hold the workout target", async () => {
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", { route_id: "loop", workout_id: "builtin-test", erg: true });
    run(backend, 30);
    const now: Telemetry = backend.telemetry();
    expect(now.erg).toBe(true);
    expect(now.workout?.target_watts).toBe(150);
    expect(now.power_10s).toBeGreaterThan(130);
    expect(now.power_10s).toBeLessThan(170);
    const recent = (await backend.handle("/api/dashboard", "GET", undefined)) as { recent_workouts: { id: string }[] };
    expect(recent.recent_workouts[0].id).toBe("builtin-test");
  });
});

describe("activities in storage", () => {
  async function rideOnce(seconds: number): Promise<Activity> {
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, seconds);
    return (await backend.handle("/api/ride/finish", "POST", undefined)) as Activity;
  }

  it("are listed, summarised, read back after a reload and deleted", async () => {
    await connectAll(backend);
    const first = await rideOnce(20);
    time += 100;
    const second = await rideOnce(10);
    const reloaded = create(storage);
    const list = (await reloaded.handle("/api/activities", "GET", undefined)) as { activities: Activity[] };
    expect(list.activities.map((a) => a.id)).toEqual([second.id, first.id]);
    const detail = (await reloaded.handle(`/api/activities/${first.id}`, "GET", undefined)) as { activity: Activity; records: { elapsed: number }[] };
    expect(detail.activity.id).toBe(first.id);
    expect(detail.records.length).toBeGreaterThanOrEqual(19);
    const dashboard = (await reloaded.handle("/api/dashboard", "GET", undefined)) as { count: number; distance_meters: number; recent: Activity[] };
    expect(dashboard.count).toBe(2);
    expect(dashboard.distance_meters).toBeCloseTo(first.distance_meters + second.distance_meters, 6);
    await expect(reloaded.handle(`/api/activities/${first.id}`, "DELETE", undefined)).rejects.toThrow();
    await reloaded.handle(`/api/activities/${first.id}?confirm=true`, "DELETE", undefined);
    expect(((await reloaded.handle("/api/activities", "GET", undefined)) as { activities: Activity[] }).activities).toHaveLength(1);
  });

  it("cannot be exported or uploaded", async () => {
    await connectAll(backend);
    const done = await rideOnce(5);
    await expect(backend.handle(`/api/activities/${done.id}/export`, "POST", undefined)).rejects.toMatchObject({ status: 501 });
    await expect(backend.handle(`/api/garmin/queue/${done.id}`, "POST", undefined)).rejects.toMatchObject({ status: 501 });
    expect(await backend.handle("/api/garmin/status", "GET", undefined)).toMatchObject({ enabled: false, connected: false });
  });
});

describe("workouts in storage", () => {
  const body = { name: "Mine", description: "d", steps: intervals };

  it("lists the built-ins, saves, edits and deletes own workouts", async () => {
    const created = (await backend.handle("/api/workouts", "POST", body)) as Workout;
    expect(created.source_format).toBe("editor");
    expect(created.total_duration).toBe(600);
    const reloaded = create(storage);
    const list = (await reloaded.handle("/api/workouts", "GET", undefined)) as { workouts: Workout[] };
    expect(list.workouts.map((w) => w.name)).toEqual(["Mine", "Built-in", "Ramp"]);
    const edited = (await reloaded.handle(`/api/workouts/${created.id}`, "PUT", { ...body, name: "Renamed" })) as Workout;
    expect(edited.id).toBe(created.id);
    await expect(reloaded.handle("/api/workouts/builtin-test", "PUT", body)).rejects.toThrow();
    await reloaded.handle(`/api/workouts/${created.id}`, "DELETE", undefined);
    expect(((await reloaded.handle("/api/workouts", "GET", undefined)) as { workouts: Workout[] }).workouts).toHaveLength(2);
  });

  it("rejects invalid steps and file imports", async () => {
    await expect(backend.handle("/api/workouts", "POST", { ...body, steps: [] })).rejects.toThrow();
    await expect(backend.handle("/api/workouts/import", "POST", new FormData())).rejects.toMatchObject({ status: 501 });
  });
});

describe("energy", () => {
  it("is shown in kilocalories converted from the work done", async () => {
    await connectAll(backend);
    await backend.handle("/api/sim/rider", "POST", { power: 300 });
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, 300);
    const live = backend.telemetry();
    const finished = (await backend.handle("/api/ride/finish", "POST", undefined)) as Activity;
    expect(finished.work_kj).toBeGreaterThan(50);
    expect(live.kcal).toBeCloseTo(finished.work_kj / 4.184 / 0.24, 1);
    expect(live.kcal).toBeLessThan(finished.work_kj);
  });
});

describe("one-way routes", () => {
  it("measure their spacing between the first and the last point and clamp instead of wrapping", () => {
    const route = new DemoRoute(oneWaySummary, geometry());
    expect(route.spacing).toBeCloseTo(LENGTH / (COUNT - 1), 9);
    const last = geometry().y[COUNT - 1];
    expect(route.elevationAt(LENGTH)).toBeCloseTo(last, 6);
    expect(route.elevationAt(LENGTH + 500)).toBeCloseTo(last, 6);
    expect(route.elevationAt(-300)).toBeCloseTo(geometry().y[0], 6);
  });

  it("stop at the end of the road and report that the ride has finished", async () => {
    await connectAll(backend);
    await backend.handle("/api/sim/rider", "POST", { power: 400 });
    await backend.handle("/api/ride/start", "POST", { route_id: "tour", start_m: LENGTH - 50 });
    run(backend, 60);
    const live = backend.telemetry();
    expect(live.finished).toBe(true);
    expect(live.position).toBeCloseTo(LENGTH, 6);
    expect(live.distance).toBeCloseTo(50, 6);
    expect(live.speed).toBe(0);
    expect(live.grade).toBe(0);
    run(backend, 10);
    expect(backend.telemetry().distance).toBeCloseTo(50, 6);
  });

  it("loops keep wrapping and never finish", async () => {
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", { route_id: "loop", start_m: LENGTH - 50 });
    run(backend, 60);
    expect(backend.telemetry().finished).toBe(false);
    expect(backend.telemetry().distance).toBeGreaterThan(50);
  });
});

describe("routes", () => {
  it("serves the list, details and refuses unknown routes", async () => {
    const list = (await backend.handle("/api/routes", "GET", undefined)) as Listing;
    expect(list.routes.map((r) => r.id)).toEqual(["loop", "tour"]);
    const detail = (await backend.handle("/api/routes/loop", "GET", undefined)) as { x: number[]; name: string };
    expect(detail.x).toHaveLength(COUNT);
    expect(detail.name).toBe("Test Loop");
    await expect(backend.handle("/api/routes/gen-1-10-1", "GET", undefined)).rejects.toThrow();
    await expect(backend.handle("/api/routes/loop/scenery", "GET", undefined)).rejects.toThrow();
  });

  it("derives elevation and gradient from the geometry", () => {
    const x = Array.from({ length: 100 }, (_, i) => i * 10);
    const flat = { ...geometry(), x, y: x.map((value) => value * 0.05), z: x.map(() => 0), spacing_m: 10 };
    const route = new DemoRoute({ ...summary, length_m: 1000 }, flat);
    expect(route.elevationAt(500)).toBeCloseTo(25, 9);
    expect(route.gradeAt(500)).toBeCloseTo(5, 9);
    expect(route.elevationAt(1500)).toBeCloseTo(25, 9);
  });
});

describe("FTP history and estimates", () => {
  type Answer = { profile: { ftp_watts: number | null }; ftp_history: FtpChange[] };

  it("records manual FTP changes like the backend and returns them with the profile", async () => {
    const first = (await backend.handle("/api/profile", "GET", undefined)) as Answer;
    expect(first.ftp_history).toMatchObject([{ ftp_watts: 250, previous_watts: null, source: "manual", activity_id: null, ride_deleted: false }]);
    const same = (await backend.handle("/api/profile", "PUT", { ...profile, graphics_quality: "low" })) as Answer;
    expect(same.ftp_history).toHaveLength(1);
    const changed = (await backend.handle("/api/profile", "PUT", { ...profile, ftp_watts: 270 })) as Answer;
    expect(changed.ftp_history[0]).toMatchObject({ ftp_watts: 270, previous_watts: 250, source: "manual" });
    await backend.handle("/api/profile", "PUT", { ...profile, ftp_watts: null });
    expect(((await backend.handle("/api/profile", "GET", undefined)) as Answer).ftp_history).toHaveLength(2);
  });

  it("shows only the five newest changes", async () => {
    for (const watts of [260, 270, 280, 290, 300, 310]) await backend.handle("/api/profile", "PUT", { ...profile, ftp_watts: watts });
    const history = ((await backend.handle("/api/profile", "GET", undefined)) as Answer).ftp_history;
    expect(history.map((c) => c.ftp_watts)).toEqual([310, 300, 290, 280, 270]);
  });

  it("gives the profile an empty history before it is saved", async () => {
    const fresh = create(memoryStorage());
    expect(await fresh.handle("/api/profile", "GET", undefined)).toEqual({ profile: null, workout_ftp_watts: null, ftp_history: [] });
  });

  async function rideWorkout(workoutId: string | null): Promise<Activity> {
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", workoutId ? { route_id: "loop", workout_id: workoutId } : { route_id: "loop" });
    run(backend, 5);
    return (await backend.handle("/api/ride/finish", "POST", undefined)) as Activity;
  }

  it("says simulated test rides give no estimate and other rides give none at all", async () => {
    const test = await rideWorkout("builtin-ramp");
    expect(test.ftp_estimate).toEqual({ test: "ramp", watts: null, basis_watts: null, reason: "simulated" });
    const detail = (await backend.handle(`/api/activities/${test.id}`, "GET", undefined)) as { activity: Activity };
    expect(detail.activity.ftp_estimate?.reason).toBe("simulated");
    const plain = await rideWorkout(null);
    expect(plain.ftp_estimate).toBeNull();
    const other = await rideWorkout("builtin-test");
    expect(other.ftp_estimate).toBeNull();
  });

  it("refuses to accept when there is no valid estimate", async () => {
    const test = await rideWorkout("builtin-ramp");
    const plain = await rideWorkout(null);
    await expect(backend.handle(`/api/activities/${test.id}/ftp-estimate/accept`, "POST", undefined)).rejects.toMatchObject({ status: 409 });
    await expect(backend.handle(`/api/activities/${plain.id}/ftp-estimate/accept`, "POST", undefined)).rejects.toMatchObject({ status: 409 });
    await expect(backend.handle("/api/activities/nothing/ftp-estimate/accept", "POST", undefined)).rejects.toMatchObject({ status: 404 });
    expect(((await backend.handle("/api/profile", "GET", undefined)) as Answer).profile.ftp_watts).toBe(250);
  });
});

describe("gamification", () => {
  it("is off by default and kept in the profile", async () => {
    const saved = (await backend.handle("/api/profile", "GET", undefined)) as { profile: { gamification: boolean } };
    expect(saved.profile.gamification).toBe(false);
    await expect(backend.handle("/api/profile", "PUT", { ...profile, gamification: "yes" })).rejects.toThrow();
    await backend.handle("/api/profile", "PUT", { ...profile, gamification: true });
    const again = (await create(storage).handle("/api/profile", "GET", undefined)) as { profile: { gamification: boolean } };
    expect(again.profile.gamification).toBe(true);
  });

  it("adds nothing to the dashboard and routes while off", async () => {
    const dashboard = (await backend.handle("/api/dashboard", "GET", undefined)) as Record<string, unknown>;
    expect(dashboard).not.toHaveProperty("progress");
    expect(await backend.handle("/api/routes/loop", "GET", undefined)).not.toHaveProperty("climbs");
  });

  it("adds empty but well-formed progress and the climbs of the route while on, and simulated rides earn nothing", async () => {
    await backend.handle("/api/profile", "PUT", { ...profile, gamification: true });
    await connectAll(backend);
    await backend.handle("/api/ride/start", "POST", { route_id: "loop" });
    run(backend, 30);
    await backend.handle("/api/ride/finish", "POST", undefined);
    const dashboard = (await backend.handle("/api/dashboard", "GET", undefined)) as { progress: Progress; count: number };
    expect(dashboard.count).toBe(1);
    expect(dashboard.progress).toMatchObject({ xp: 0, level: 1, rides: 0 });
    expect(dashboard.progress.achievements.every((a) => a.earned_at === null)).toBe(true);
    const detail = (await backend.handle("/api/routes/loop", "GET", undefined)) as { climbs: { id: string; best_seconds: number | null }[] };
    expect(detail.climbs).toEqual([expect.objectContaining({ id: "here", best_seconds: null })]);
  });
});
