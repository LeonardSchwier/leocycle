import type {
  Activity, ActivityRecord, Dashboard, DeviceKind, DeviceStatus, DeviceStatuses, DiscoveredDevice, GarminStatus,
  FtpChange, FtpEstimate, LiveMessage, Profile, Progress, Quality, Telemetry, Workout, WorkoutStep,
} from "../api/types";
import { i18n, t, type Language } from "../i18n";
import type { DemoData } from "./data";
import {
  AERO_PROFILES, ErgController, GradeController, heartZone, NormalizedPower, powerZone,
  RollingAverage, ROLLING_PROFILES, SimulatedRider, stepSpeed, Totals, type RiderParams,
} from "./engine";
import { kcalFromKj } from "../lib/energy";
import { DemoError } from "./errors";
import { DemoRoute } from "./route";
import { readJson, writeJson, type KeyValue } from "./storage";
import { assumedFtp, flatten, present, WorkoutExecutor, type StoredWorkout } from "./workouts";

const MAX_TICK_SECONDS = 0.5;
const FINISH_TOLERANCE_M = 0.01;
const SIM_EMIT_SECONDS = 0.25;
const MAX_STORED_ACTIVITIES = 25;
const MAX_STORED_RECORDS = 600;
const FTP_TESTS: Record<string, FtpEstimate["test"]> = { "builtin-ramp": "ramp", "builtin-ftp-test-20": "twenty" };
const FTP_HISTORY_SHOWN = 5;
const KINDS: DeviceKind[] = ["trainer", "power_meter", "heart_rate"];

export interface Clock {
  now(): number;
  wall(): number;
}

export interface BackendOptions {
  data: DemoData;
  storage: KeyValue;
  clock: Clock;
  noise: () => number;
}

interface StoredProfile extends Profile {
  created_at: string;
  updated_at: string;
}

interface Connected {
  id: string;
  name: string;
}

class Ride {
  speed = 0;
  distance = 0;
  elapsed = 0;
  ascent = 0;
  height: number;
  nextRecordAt = 1;
  readonly power = new Totals();
  readonly heart = new Totals();
  readonly cadence = new Totals();
  readonly normalized = new NormalizedPower();
  readonly rolling = { 3: new RollingAverage(3), 10: new RollingAverage(10), 30: new RollingAverage(30) };
  readonly records: ActivityRecord[] = [];

  constructor(
    readonly activity: Activity,
    readonly route: DemoRoute,
    readonly startM: number,
    readonly params: RiderParams,
    readonly executor: WorkoutExecutor | null,
    readonly erg: boolean,
    readonly workoutFtp: number,
    readonly maxHr: number | null,
  ) {
    this.height = route.elevationAt(startM);
  }

  get position(): number {
    return this.startM + this.distance;
  }

  get finished(): boolean {
    return this.route.oneWay && this.position >= this.route.length - FINISH_TOLERANCE_M;
  }

  get grade(): number {
    return this.finished ? 0 : this.route.gradeAt(this.position);
  }

  aggregates() {
    const normalized = this.normalized.value;
    const average = this.power.average;
    const round = (value: number | null, digits: number) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits);
    return {
      duration_seconds: round(this.elapsed, 1) ?? 0,
      distance_meters: round(this.distance, 1) ?? 0,
      elevation_gain_meters: round(this.ascent, 1) ?? 0,
      average_power: round(average, 1),
      maximum_power: this.power.maximum,
      normalized_power: round(normalized, 1),
      variability_index: normalized && average ? round(normalized / average, 2) : null,
      average_heart_rate: round(this.heart.average, 1),
      maximum_heart_rate: this.heart.maximum,
      average_speed: this.elapsed ? this.distance / this.elapsed : null,
      average_cadence: round(this.cadence.average, 1),
      work_kj: round(this.power.total / 1000, 1) ?? 0,
    };
  }
}

const hex = (): string => crypto.randomUUID().replaceAll("-", "");

const between = (value: unknown, low: number, high: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;

export class FakeBackend {
  private readonly listeners = new Set<(message: LiveMessage) => void>();
  private readonly rider: SimulatedRider;
  private readonly connected: Partial<Record<DeviceKind, Connected>> = {};
  private readonly meter = { power: null as number | null, cadence: null as number | null };
  private pulse: number | null = null;
  private simClock = 0;
  private state: "idle" | "running" | "paused" = "idle";
  private pauseReason: string | null = null;
  private ride: Ride | null = null;
  private readonly grade = new GradeController();
  private readonly erg = new ErgController();
  private controlled: number | null = null;
  private readonly routes = new Map<string, Promise<DemoRoute>>();

  constructor(private readonly options: BackendOptions) {
    this.rider = new SimulatedRider(options.noise);
  }

  subscribe(listener: (message: LiveMessage) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit(message: LiveMessage): void {
    this.listeners.forEach((listener) => listener(message));
  }

  private get store(): KeyValue {
    return this.options.storage;
  }

  private get language(): Language {
    return i18n.language();
  }

  initialMessages(): LiveMessage[] {
    return [{ type: "device_status", devices: this.deviceStatus() }, { type: "activity_state", ...this.snapshot() }];
  }

  async handle(path: string, method: string, body: unknown): Promise<unknown> {
    const url = new URL(path, "http://demo.invalid");
    const route = url.pathname;
    const match = (pattern: RegExp) => pattern.exec(route);
    const is = (verb: string, pattern: RegExp) => method === verb && pattern.test(route);
    let found: RegExpExecArray | null;

    if (is("GET", /^\/api\/session$/)) return { token: "demo", simulate: true };
    if (is("GET", /^\/api\/health$/)) return { app: "leocycle", status: "ok", demo: true };
    if (is("GET", /^\/api\/language$/)) return { language: this.storedLanguage() };
    if (is("PUT", /^\/api\/language$/)) return this.putLanguage(body);
    if (is("GET", /^\/api\/profile$/)) return this.getProfile();
    if (is("PUT", /^\/api\/profile$/)) return this.putProfile(body);
    if (is("PUT", /^\/api\/profile\/camera$/)) return this.putCamera(body);
    if (is("GET", /^\/api\/devices$/)) return { devices: [] };
    if (is("GET", /^\/api\/devices\/status$/)) return this.deviceStatus();
    if (is("POST", /^\/api\/devices\/scan$/)) return { devices: this.simulatedDevices() };
    if (is("POST", /^\/api\/devices\/connect$/)) return this.connect(body);
    if (is("POST", /^\/api\/devices\/disconnect$/)) return this.disconnect(body);
    if (method === "DELETE" && match(/^\/api\/devices\/[^/]+$/)) return { devices: [] };
    if (is("GET", /^\/api\/workouts$/)) return this.listWorkouts();
    if (is("POST", /^\/api\/workouts$/)) return this.saveWorkout(body, null);
    if (is("POST", /^\/api\/workouts\/import$/)) throw this.unavailable();
    if (method === "PUT" && (found = match(/^\/api\/workouts\/([^/]+)$/))) return this.saveWorkout(body, found[1]);
    if (method === "DELETE" && (found = match(/^\/api\/workouts\/([^/]+)$/))) return this.deleteWorkout(found[1]);
    if (is("GET", /^\/api\/routes$/)) return this.data.listing(this.language);
    if (method === "GET" && (found = match(/^\/api\/routes\/([^/]+)\/scenery$/))) return this.scenery(found[1]);
    if (method === "GET" && (found = match(/^\/api\/routes\/([^/]+)$/))) return this.routeDetail(found[1]);
    if (is("GET", /^\/api\/ride$/)) return this.telemetry();
    if (is("POST", /^\/api\/ride\/start$/)) return this.start(body);
    if (is("POST", /^\/api\/ride\/pause$/)) return this.pause("user");
    if (is("POST", /^\/api\/ride\/resume$/)) return this.resume();
    if (is("POST", /^\/api\/ride\/finish$/)) return this.finish();
    if (is("POST", /^\/api\/ride\/discard$/)) return this.discard();
    if (is("GET", /^\/api\/recovery$/)) return { activities: [] };
    if (is("GET", /^\/api\/dashboard$/)) return this.dashboard();
    if (is("GET", /^\/api\/activities$/)) return { activities: this.activities() };
    if (method === "GET" && (found = match(/^\/api\/activities\/([^/]+)$/))) return this.activityDetail(found[1]);
    if (method === "DELETE" && (found = match(/^\/api\/activities\/([^/]+)$/)))
      return this.deleteActivity(found[1], url.searchParams.get("confirm") === "true");
    if (is("GET", /^\/api\/garmin\/status$/)) return this.garmin();
    if (is("POST", /^\/api\/sim\/rider$/)) return this.simRider(body);
    if (method === "POST" && (found = match(/^\/api\/activities\/([^/]+)\/ftp-estimate\/accept$/))) return this.acceptFtp(found[1]);
    if (/^\/api\/(garmin|activities)\//.test(route)) throw this.unavailable();
    throw new DemoError(404, t.demo.errors.notFound);
  }

  private get data(): DemoData {
    return this.options.data;
  }

  private unavailable(): DemoError {
    return new DemoError(501, t.demo.errors.unavailable);
  }

  private garmin(): GarminStatus {
    return { enabled: false, connected: false, auto_upload: false, mfa_pending: false, pending: 0, uploaded: 0, last_error: null };
  }

  private storedLanguage(): Language {
    const stored = this.store.get("language");
    if (stored === "en" || stored === "de") return stored;
    return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
  }

  private putLanguage(body: unknown): { language: Language } {
    const language = (body as { language?: unknown } | null)?.language;
    if (language !== "en" && language !== "de") throw new DemoError(422, t.demo.errors.invalidInput("language"));
    this.store.set("language", language);
    return { language };
  }

  private profile(): StoredProfile | null {
    const stored = readJson<StoredProfile | null>(this.store, "profile", null);
    return stored ? { ...stored, gamification: stored.gamification ?? false } : null;
  }

  private ftpHistory(): FtpChange[] {
    const rides = new Set(this.activities().map((a) => a.id));
    return readJson<Omit<FtpChange, "ride_deleted">[]>(this.store, "ftp_history", [])
      .slice(0, FTP_HISTORY_SHOWN)
      .map((change) => {
        const exists = change.activity_id !== null && rides.has(change.activity_id);
        return { ...change, activity_id: exists ? change.activity_id : null, ride_deleted: change.source === "activity" && !exists };
      });
  }

  private addFtpChange(watts: number, previous: number | null, activityId: string | null): void {
    const change = {
      changed_at: new Date(this.options.clock.wall() * 1000).toISOString(), ftp_watts: watts, previous_watts: previous,
      source: activityId ? "activity" : "manual", activity_id: activityId,
    };
    writeJson(this.store, "ftp_history", [change, ...readJson<unknown[]>(this.store, "ftp_history", [])]);
  }

  private getProfile() {
    const profile = this.profile();
    return {
      profile,
      workout_ftp_watts: profile ? profile.ftp_watts || assumedFtp(profile.weight_kg) : null,
      ftp_history: this.ftpHistory(),
    };
  }

  private putProfile(body: unknown) {
    const input = (body ?? {}) as Record<string, unknown>;
    const choice = <T extends string>(key: string, allowed: readonly T[], fallback: T): T | null => {
      const value = input[key] ?? fallback;
      return allowed.includes(value as T) ? (value as T) : null;
    };
    const optional = (key: string, low: number, high: number): number | null | undefined => {
      const value = input[key] ?? null;
      return value === null ? null : between(value, low, high) ? value : undefined;
    };
    const fields: [string, unknown][] = [
      ["weight_kg", between(input.weight_kg, 30, 250) ? input.weight_kg : undefined],
      ["bike_weight_kg", between(input.bike_weight_kg, 4, 40) ? input.bike_weight_kg : undefined],
      ["ftp_watts", optional("ftp_watts", 50, 600)],
      ["max_hr", optional("max_hr", 100, 230)],
      ["preferred_camera", choice("preferred_camera", ["first", "third"], "third") ?? undefined],
      ["units", choice("units", ["metric", "imperial"], "metric") ?? undefined],
      ["rolling_profile", choice("rolling_profile", ["asphalt", "rough_asphalt", "gravel"], "asphalt") ?? undefined],
      ["aero_profile", choice("aero_profile", ["drops", "hoods", "upright"], "hoods") ?? undefined],
      ["max_speed_kmh", between(input.max_speed_kmh ?? 80, 30, 120) ? (input.max_speed_kmh ?? 80) : undefined],
      ["graphics_quality", choice("graphics_quality", ["auto", "low", "balanced", "high"], "auto") ?? undefined],
      ["gamification", typeof input.gamification === "boolean" || input.gamification === undefined ? (input.gamification ?? false) : undefined],
    ];
    const bad = fields.filter(([, value]) => value === undefined).map(([key]) => key);
    if (bad.length) throw new DemoError(422, t.demo.errors.invalidInput(bad.join(", ")));
    const now = new Date(this.options.clock.wall() * 1000).toISOString();
    const previous = this.profile();
    const saved = { ...Object.fromEntries(fields), created_at: previous?.created_at ?? now, updated_at: now } as unknown as StoredProfile;
    writeJson(this.store, "profile", saved);
    const before = previous?.ftp_watts ?? null;
    if (saved.ftp_watts !== null && saved.ftp_watts !== before) this.addFtpChange(saved.ftp_watts, before, null);
    return { profile: saved, ftp_history: this.ftpHistory() };
  }

  private putCamera(body: unknown) {
    const camera = (body as { preferred_camera?: unknown } | null)?.preferred_camera;
    if (camera !== "first" && camera !== "third") throw new DemoError(422, t.demo.errors.invalidInput("preferred_camera"));
    const profile = this.profile();
    if (profile) writeJson(this.store, "profile", { ...profile, preferred_camera: camera });
    return { profile: this.profile() };
  }

  simulatedDevices(): DiscoveredDevice[] {
    return [
      { id: "sim:trainer", name: t.demo.devices.trainer, kinds: ["trainer"], rssi: null, simulated: true },
      { id: "sim:power", name: t.demo.devices.power, kinds: ["power_meter"], rssi: null, simulated: true },
      { id: "sim:heart", name: t.demo.devices.heart, kinds: ["heart_rate"], rssi: null, simulated: true },
    ];
  }

  deviceStatus(): DeviceStatuses {
    const entry = (kind: DeviceKind): DeviceStatus => {
      const device = this.connected[kind];
      const status: DeviceStatus = {
        state: device ? "connected" : "disconnected",
        device_id: device?.id ?? null,
        name: device?.name ?? null,
        simulated: !!device,
      };
      if (kind === "trainer" && device) {
        status.capabilities = { simulation: true, target_power: true, resistance: true };
        status.reported_power = null;
        status.last_error = null;
      }
      return status;
    };
    return { trainer: entry("trainer"), power_meter: entry("power_meter"), heart_rate: entry("heart_rate") };
  }

  private connect(body: unknown): DeviceStatuses {
    const { device_id: id, kind } = (body ?? {}) as { device_id?: string; kind?: DeviceKind };
    if (!id || !kind || !KINDS.includes(kind)) throw new DemoError(422, t.demo.errors.invalidInput("device_id, kind"));
    const device = this.simulatedDevices().find((d) => d.id === id && d.kinds.includes(kind));
    if (!device) throw new DemoError(404, t.demo.errors.unknownDevice);
    this.connected[kind] = { id: device.id, name: device.name };
    if (kind === "trainer") this.resetControl();
    this.emitSimulated(kind);
    this.emit({ type: "device_status", devices: this.deviceStatus() });
    return this.deviceStatus();
  }

  private disconnect(body: unknown): DeviceStatuses {
    const kind = (body as { kind?: DeviceKind } | null)?.kind;
    if (!kind || !KINDS.includes(kind)) throw new DemoError(422, t.demo.errors.invalidInput("kind"));
    delete this.connected[kind];
    if (kind === "power_meter") this.meter.power = this.meter.cadence = null;
    if (kind === "heart_rate") this.pulse = null;
    if (kind === "trainer") {
      this.rider.targetPower = null;
      this.rider.grade = 0;
    }
    this.emit({ type: "device_status", devices: this.deviceStatus() });
    return this.deviceStatus();
  }

  connectSimulated(): void {
    this.simulatedDevices().forEach((device) => this.connect({ device_id: device.id, kind: device.kinds[0] }));
  }

  private emitSimulated(kind: DeviceKind): void {
    const now = this.options.clock.now();
    if (kind === "power_meter" && this.connected.power_meter) {
      const power = Math.round(this.rider.power(now));
      this.meter.power = power;
      this.meter.cadence = power ? Math.round(88 + 4 * Math.sin(now / 5)) : 0;
    }
    if (kind === "heart_rate" && this.connected.heart_rate) {
      const wanted = 90 + 0.32 * this.rider.power(now);
      this.rider.heartRate += (wanted - this.rider.heartRate) * 0.01;
      this.pulse = Math.round(this.rider.heartRate);
    }
  }

  private simRider(body: unknown) {
    const power = (body as { power?: unknown } | null)?.power;
    if (!between(power, 0, 1500)) throw new DemoError(422, t.demo.errors.invalidInput("power"));
    this.rider.basePower = power;
    return { power };
  }

  private route(id: string): Promise<DemoRoute> {
    let found = this.routes.get(id);
    if (!found) {
      found = (async () => {
        const listing = await this.data.listing(this.language);
        const summary = listing.routes.find((r) => r.id === id);
        if (!summary) throw new DemoError(404, t.demo.errors.unknownRoute(id));
        return new DemoRoute(summary, await this.data.geometry(id));
      })();
      found.catch(() => this.routes.delete(id));
      this.routes.set(id, found);
    }
    return found;
  }

  private async routeDetail(id: string) {
    const detail = (await this.route(id)).detail();
    const profile = this.profile();
    if (!profile?.gamification) return detail;
    return { ...detail, climbs: (await this.data.progress(this.language)).climbs.filter((c) => c.route_id === id) };
  }

  private acceptFtp(id: string) {
    const found = this.activities().find((a) => a.id === id);
    if (!found) throw new DemoError(404, t.demo.errors.activityNotFound);
    const estimate = found.ftp_estimate;
    if (!estimate || estimate.watts === null) throw new DemoError(409, t.demo.errors.noFtpEstimate);
    const profile = this.profile();
    if (!profile) throw new DemoError(409, t.demo.errors.profileMissing);
    const previous = profile.ftp_watts;
    const saved = { ...profile, ftp_watts: estimate.watts, updated_at: new Date(this.options.clock.wall() * 1000).toISOString() };
    writeJson(this.store, "profile", saved);
    if (previous !== estimate.watts) this.addFtpChange(estimate.watts, previous, id);
    return { profile: saved, previous_ftp_watts: previous, ftp_history: this.ftpHistory() };
  }

  private ftpEstimate(workoutId: string | null): FtpEstimate | null {
    const test = workoutId ? FTP_TESTS[workoutId] : undefined;
    return test ? { test, watts: null, basis_watts: null, reason: "simulated" } : null;
  }

  private async scenery(id: string) {
    const route = await this.route(id);
    if (!route.geometry.real) throw new DemoError(404, t.demo.errors.noScenery);
    return this.data.scenery(id);
  }

  private ownWorkouts(): StoredWorkout[] {
    return readJson<StoredWorkout[]>(this.store, "workouts", []);
  }

  private async listWorkouts(): Promise<{ workouts: Workout[] }> {
    const builtin = await this.data.workouts(this.language);
    return { workouts: [...this.ownWorkouts().map(present), ...builtin.workouts] };
  }

  private saveWorkout(body: unknown, id: string | null): Workout {
    const input = (body ?? {}) as { name?: unknown; description?: unknown; steps?: unknown };
    const name = input.name;
    const description = input.description ?? "";
    if (typeof name !== "string" || !name.length || name.length > 120) throw new DemoError(422, t.demo.errors.invalidInput("name"));
    if (typeof description !== "string" || description.length > 2000) throw new DemoError(422, t.demo.errors.invalidInput("description"));
    flatten(input.steps);
    const own = this.ownWorkouts();
    const existing = id ? own.find((w) => w.id === id) : undefined;
    if (id && !existing) throw new DemoError(404, t.demo.errors.onlyOwnEdit);
    const saved: StoredWorkout = {
      id: existing?.id ?? hex(), name, description, source_format: existing?.source_format ?? "editor", steps: input.steps as WorkoutStep[],
    };
    writeJson(this.store, "workouts", existing ? own.map((w) => (w.id === id ? saved : w)) : [saved, ...own]);
    return present(saved);
  }

  private deleteWorkout(id: string) {
    const own = this.ownWorkouts();
    if (!own.some((w) => w.id === id)) throw new DemoError(404, t.demo.errors.onlyOwnDelete);
    writeJson(this.store, "workouts", own.filter((w) => w.id !== id));
    return { deleted: id };
  }

  private async findWorkout(id: string): Promise<Workout> {
    const found = (await this.listWorkouts()).workouts.find((w) => w.id === id);
    if (!found) throw new DemoError(404, t.demo.errors.workoutNotFound);
    return found;
  }

  private rideParams(profile: Profile): RiderParams {
    return {
      riderWeightKg: profile.weight_kg,
      bikeWeightKg: profile.bike_weight_kg,
      crr: ROLLING_PROFILES[profile.rolling_profile ?? "asphalt"],
      cda: AERO_PROFILES[profile.aero_profile ?? "hoods"],
      maxSpeedMs: (profile.max_speed_kmh ?? 80) / 3.6,
    };
  }

  private current(): Ride {
    if (!this.ride) throw new DemoError(409, t.demo.errors.noRide);
    return this.ride;
  }

  private async start(body: unknown) {
    const input = (body ?? {}) as { route_id?: unknown; start_m?: unknown; workout_id?: unknown; erg?: unknown };
    if (typeof input.route_id !== "string") throw new DemoError(422, t.demo.errors.invalidInput("route_id"));
    if (this.state !== "idle") throw new DemoError(409, t.demo.errors.rideRunning);
    const profile = this.profile();
    if (!profile) throw new DemoError(409, t.demo.errors.profileMissing);
    const route = await this.route(input.route_id);
    if (!this.connected.power_meter) throw new DemoError(409, t.demo.errors.noPowerMeter);
    const workout = typeof input.workout_id === "string" ? await this.findWorkout(input.workout_id) : null;
    const startM = route.clamp(Number(input.start_m ?? 0)) || 0;
    const name = workout ? workout.name : `Free Ride – ${route.summary.name}`;
    const ftp = profile.ftp_watts;
    const workoutFtp = Number(ftp || assumedFtp(profile.weight_kg));
    const erg = !!(workout && input.erg);
    const activity: Activity & { workout_id: string | null } = {
      workout_id: workout ? workout.id : null,
      id: hex(), name: `${name} (Simulation)`, status: "recording", started_at: this.options.clock.wall(),
      duration_seconds: 0, distance_meters: 0, elevation_gain_meters: 0, average_power: null, maximum_power: null,
      normalized_power: null, variability_index: null, average_heart_rate: null, maximum_heart_rate: null, average_speed: null,
      average_cadence: null, work_kj: 0, ftp_at_activity: ftp, fit_file_path: null, simulated: true, sync_status: null,
    };
    const executor = workout ? new WorkoutExecutor(workout.id, workout.name, workout.segments, workoutFtp) : null;
    this.ride = new Ride(activity, route, startM, this.rideParams(profile), executor, erg, workoutFtp, profile.max_hr);
    if (workout) this.rememberWorkout(workout);
    this.resetControl();
    this.state = "running";
    this.pauseReason = null;
    this.announce();
    return activity;
  }

  private rememberWorkout(workout: Workout): void {
    const recent = readJson<{ id: string; name: string }[]>(this.store, "recent_workouts", []);
    writeJson(this.store, "recent_workouts", [{ id: workout.id, name: workout.name }, ...recent.filter((r) => r.id !== workout.id)].slice(0, 5));
  }

  private resetControl(): void {
    this.grade.reset();
    this.erg.reset();
    this.controlled = null;
  }

  private pause(reason: string) {
    this.current();
    if (this.state === "running") {
      this.state = "paused";
      this.pauseReason = reason;
      this.ride!.speed = 0;
      this.makeTrainerSafe();
      this.announce();
    }
    return this.snapshot();
  }

  private resume() {
    this.current();
    if (this.state !== "paused") throw new DemoError(409, t.demo.errors.notPaused);
    this.resetControl();
    this.state = "running";
    this.pauseReason = null;
    this.announce();
    return this.snapshot();
  }

  private makeTrainerSafe(): void {
    if (this.connected.trainer) {
      this.rider.grade = 0;
      this.rider.targetPower = null;
    }
  }

  private finish(): Activity {
    const ride = this.current();
    const workoutId = (ride.activity as Activity & { workout_id?: string | null }).workout_id ?? null;
    const finished: Activity = {
      ...ride.activity, ...ride.aggregates(), status: "completed", ftp_estimate: this.ftpEstimate(workoutId),
    };
    this.state = "idle";
    this.pauseReason = null;
    this.ride = null;
    this.makeTrainerSafe();
    this.saveActivity(finished, ride.records);
    this.announce();
    return finished;
  }

  private discard() {
    this.current();
    this.state = "idle";
    this.ride = null;
    this.makeTrainerSafe();
    this.announce();
    return this.snapshot();
  }

  private activities(): Activity[] {
    return readJson<Activity[]>(this.store, "activities", []);
  }

  private saveActivity(activity: Activity, records: ActivityRecord[]): void {
    const stride = Math.max(Math.ceil(records.length / MAX_STORED_RECORDS), 1);
    const kept = [activity, ...this.activities()].sort((a, b) => b.started_at - a.started_at);
    kept.slice(MAX_STORED_ACTIVITIES).forEach((old) => this.store.remove(`records:${old.id}`));
    writeJson(this.store, "activities", kept.slice(0, MAX_STORED_ACTIVITIES));
    writeJson(this.store, `records:${activity.id}`, records.filter((_, i) => i % stride === 0));
  }

  private activityDetail(id: string) {
    const activity = this.activities().find((a) => a.id === id);
    if (!activity) throw new DemoError(404, t.demo.errors.activityNotFound);
    return { activity: { ...activity, ftp_estimate: activity.ftp_estimate ?? null }, records: readJson<ActivityRecord[]>(this.store, `records:${id}`, []), events: [] };
  }

  private deleteActivity(id: string, confirmed: boolean) {
    if (!confirmed) throw new DemoError(409, t.demo.errors.confirmDelete);
    if (!this.activities().some((a) => a.id === id)) throw new DemoError(404, t.demo.errors.activityNotFound);
    writeJson(this.store, "activities", this.activities().filter((a) => a.id !== id));
    this.store.remove(`records:${id}`);
    return { deleted: id };
  }

  private async dashboard(): Promise<Dashboard & { devices: DeviceStatuses }> {
    const progress: { progress?: Progress } = this.profile()?.gamification ? { progress: await this.data.progress(this.language) } : {};
    const done = this.activities().filter((a) => a.status === "completed" || a.status === "incomplete");
    const weighted = (pairs: [number, number][]): number | null => {
      const total = pairs.reduce((sum, [, w]) => sum + w, 0);
      return total ? pairs.reduce((sum, [v, w]) => sum + v * w, 0) / total : null;
    };
    const heart = done.filter((a) => a.average_heart_rate).map((a): [number, number] => [a.average_heart_rate!, a.duration_seconds]);
    const power = done.filter((a) => a.average_power !== null).map((a): [number, number] => [a.average_power!, a.duration_seconds]);
    return {
      ...progress,
      count: done.length,
      duration_seconds: done.reduce((sum, a) => sum + a.duration_seconds, 0),
      distance_meters: done.reduce((sum, a) => sum + a.distance_meters, 0),
      average_power: weighted(power),
      average_heart_rate: weighted(heart),
      recent: done.slice(0, 5),
      recent_workouts: readJson<{ id: string; name: string }[]>(this.store, "recent_workouts", []),
      devices: this.deviceStatus(),
    };
  }

  private readings(): { power: number | null; heart: number | null; cadence: number | null; quality: Telemetry["quality"] } {
    const quality = (present: boolean): Quality => (present ? "ok" : "unavailable");
    return {
      power: this.meter.power,
      heart: this.pulse,
      cadence: this.meter.cadence,
      quality: {
        power: quality(this.meter.power !== null),
        heart_rate: quality(this.pulse !== null),
        cadence: quality(this.meter.cadence !== null),
      },
    };
  }

  tick(seconds: number): void {
    this.simClock += seconds;
    if (this.simClock >= SIM_EMIT_SECONDS) {
      this.simClock = 0;
      this.emitSimulated("power_meter");
      this.emitSimulated("heart_rate");
    }
    const ride = this.ride;
    if (!ride || this.state !== "running") return;
    const dt = Math.min(Math.max(seconds, 0), MAX_TICK_SECONDS);
    const readings = this.readings();
    const now = this.options.clock.now();
    Object.values(ride.rolling).forEach((window) => window.add(now, readings.power));
    const before = ride.speed;
    ride.speed = stepSpeed(ride.speed, readings.power ?? 0, ride.grade, ride.params, dt);
    let travelled = ((before + ride.speed) / 2) * dt;
    if (ride.route.oneWay) {
      const remaining = Math.max(ride.route.length - ride.position, 0);
      if (travelled >= remaining) {
        travelled = remaining;
        ride.speed = 0;
      }
    }
    ride.distance += travelled;
    ride.elapsed += dt;
    const height = ride.route.elevationAt(ride.position);
    ride.ascent += Math.max(height - ride.height, 0);
    ride.height = height;
    ride.executor?.advance(dt, travelled);
    if (ride.elapsed + 1e-6 >= ride.nextRecordAt) {
      ride.nextRecordAt += 1;
      this.record(ride, readings);
    }
    this.controlTrainer(ride, now);
  }

  private record(ride: Ride, readings: ReturnType<FakeBackend["readings"]>): void {
    const round = (value: number) => Math.round(value * 100) / 100;
    ride.power.add(readings.power);
    ride.heart.add(readings.heart);
    ride.cadence.add(readings.cadence || null);
    ride.normalized.addSecond(readings.power);
    ride.records.push({ elapsed: round(ride.elapsed), power: readings.power, heart_rate: readings.heart, elevation: round(ride.height) });
  }

  private controlTrainer(ride: Ride, now: number): void {
    if (!this.connected.trainer) return;
    const target = ride.executor && ride.erg ? ride.executor.targetWatts() : null;
    if (target !== null) {
      if (this.controlled === null) this.erg.reset();
      this.controlled = ride.executor ? ride.executor.index : 0;
      const measured = this.meter.power !== null ? ride.rolling[3].value : null;
      const watts = this.erg.update(target, measured, now);
      if (watts !== null) this.rider.targetPower = watts;
      return;
    }
    if (this.controlled !== null) {
      this.grade.reset();
      this.controlled = null;
    }
    const grade = this.grade.update(ride.grade, now);
    if (grade !== null) {
      this.rider.grade = grade;
      this.rider.targetPower = null;
    }
  }

  private announce(): void {
    this.emit({ type: "activity_state", ...this.snapshot() });
  }

  snapshot() {
    const ride = this.ride;
    return {
      state: this.state,
      pause_reason: this.pauseReason,
      activity_id: ride ? ride.activity.id : null,
      route_id: ride ? ride.route.summary.id : null,
      erg: ride ? ride.erg : false,
    };
  }

  telemetry(): Telemetry & { type: "telemetry" } {
    const readings = this.readings();
    const message: Telemetry & { type: "telemetry" } = {
      type: "telemetry",
      ...this.snapshot(),
      power: readings.power,
      heart_rate: readings.heart,
      cadence: readings.cadence,
      quality: readings.quality,
      simulated: Object.keys(this.connected).length > 0,
    };
    const ride = this.ride;
    if (!ride) return message;
    const totals = ride.aggregates();
    return {
      ...message,
      power_3s: ride.rolling[3].value,
      power_10s: ride.rolling[10].value,
      power_30s: ride.rolling[30].value,
      average_power: totals.average_power,
      normalized_power: totals.normalized_power,
      variability_index: totals.variability_index,
      kcal: Math.round(kcalFromKj(ride.power.total / 1000) * 10) / 10,
      power_zone: powerZone(ride.rolling[3].value, ride.activity.ftp_at_activity),
      heart_zone: heartZone(readings.heart, ride.maxHr),
      speed: ride.speed * 3.6,
      average_speed: ride.elapsed ? (ride.distance / ride.elapsed) * 3.6 : 0,
      distance: ride.distance,
      position: ride.route.clamp(ride.position),
      finished: ride.finished,
      elapsed_time: ride.elapsed,
      grade: ride.grade,
      elevation: ride.height,
      ascent: ride.ascent,
      ftp: ride.workoutFtp,
      workout: ride.executor ? ride.executor.snapshot() : null,
    };
  }

  publishTelemetry(): void {
    this.emit(this.telemetry());
  }
}
