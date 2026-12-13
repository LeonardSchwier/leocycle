export type DeviceKind = "trainer" | "power_meter" | "heart_rate";
export type RideStateName = "idle" | "running" | "paused";
export type Camera = "first" | "third";
export type Quality = "ok" | "unavailable" | "lost" | "invalid" | "estimated";

export interface Profile {
  weight_kg: number;
  bike_weight_kg: number;
  ftp_watts: number | null;
  max_hr: number | null;
  preferred_camera: Camera;
  units: "metric" | "imperial";
  rolling_profile: "asphalt" | "rough_asphalt" | "gravel";
  aero_profile: "drops" | "hoods" | "upright";
  max_speed_kmh: number;
  graphics_quality: "auto" | "low" | "balanced" | "high";
  gamification: boolean;
  updated_at?: string;
}

export type FtpReason = "simulated" | "too_short" | "not_completed" | "gaps" | "out_of_range";

export interface FtpEstimate {
  test: "ramp" | "twenty";
  watts: number | null;
  basis_watts: number | null;
  reason: FtpReason | null;
}

export interface FtpChange {
  changed_at: string;
  ftp_watts: number;
  previous_watts: number | null;
  source: "manual" | "activity";
  activity_id: string | null;
  ride_deleted: boolean;
}

export interface DeviceStatus {
  state: "disconnected" | "connecting" | "connected" | "lost";
  device_id: string | null;
  name: string | null;
  simulated: boolean;
  capabilities?: { simulation: boolean; target_power: boolean; resistance: boolean };
  reported_power?: number | null;
  last_error?: string | null;
}

export type DeviceStatuses = Record<DeviceKind, DeviceStatus>;

export interface DiscoveredDevice {
  id: string;
  name: string;
  kinds: DeviceKind[];
  rssi: number | null;
  simulated: boolean;
}

export interface KnownDevice {
  bluetooth_identifier: string;
  device_type: DeviceKind;
  name: string;
  last_connected_at: string;
  auto_connect: boolean;
}

export type StepType = "warmup" | "cooldown" | "steady" | "interval" | "recovery";
export type TargetType = "watts" | "ftp_percent" | "none";

export interface LeafStep {
  step_type: StepType;
  duration_seconds: number | null;
  distance_meters: number | null;
  target_type: TargetType;
  target_value: number | null;
  target_value_end: number | null;
}

export interface RepeatStep {
  step_type: "repeat";
  repeat_count: number;
  steps: LeafStep[];
}

export type WorkoutStep = LeafStep | RepeatStep;

export interface Segment extends LeafStep {
  label: string;
}

export interface Workout {
  id: string;
  name: string;
  description: string;
  source_format: "builtin" | "editor" | "zwo" | "erg" | "fit";
  steps: WorkoutStep[];
  segments: Segment[];
  total_duration: number | null;
  total_steps: number;
}

export interface RouteSummary {
  id: string;
  name: string;
  region: string;
  kind: "loop" | "out_and_back" | "one_way";
  description: string;
  length_m: number;
  ascent_m: number;
  max_grade: number;
  start_points: { name: string; distance_m: number }[];
  profile: number[];
}

export interface TerrainTile {
  x: number;
  z: number;
  step: number;
  n: number;
  h: number[];
  k: number[];
  skip?: number[];
}

export interface Landmark {
  kind: "gate" | "column";
  x: number;
  y: number;
  z: number;
}

export interface Scenery {
  theme: string;
  sea: boolean;
  road: number[];
  terrain: { tiles: TerrainTile[] };
  buildings: { p: number[]; h: number; y: number }[];
  walls: { p: number[] }[];
  trees: [number, number, number, number][];
  roads: { w: number; p: number[] }[];
  landmarks: Landmark[];
}

export interface RouteDetail extends RouteSummary {
  real?: boolean;
  lane?: number;
  attribution?: string[];
  seed: number;
  spacing_m: number;
  x: number[];
  y: number[];
  z: number[];
  biomes: { from_m: number; kind: "village" | "field" | "meadow" | "forest" | "coast" | "alpine" }[];
  climbs?: Climb[];
}

export interface WorkoutState {
  workout_id: string;
  name: string;
  finished: boolean;
  index: number;
  count: number;
  step: (Segment & { target_watts: number | null }) | null;
  next_step: (Segment & { target_watts: number | null }) | null;
  target_watts: number | null;
  remaining_seconds: number | null;
  remaining_meters: number | null;
  progress: number;
}

export interface Telemetry {
  state: RideStateName;
  pause_reason: string | null;
  activity_id: string | null;
  route_id: string | null;
  erg: boolean;
  simulated: boolean;
  power: number | null;
  heart_rate: number | null;
  cadence: number | null;
  quality: Record<"power" | "heart_rate" | "cadence", Quality>;
  power_3s?: number | null;
  power_10s?: number | null;
  power_30s?: number | null;
  average_power?: number | null;
  normalized_power?: number | null;
  variability_index?: number | null;
  kcal?: number;
  power_zone?: string | null;
  heart_zone?: string | null;
  speed?: number;
  average_speed?: number;
  distance?: number;
  position?: number;
  finished?: boolean;
  elapsed_time?: number;
  grade?: number;
  elevation?: number;
  ascent?: number;
  ftp?: number;
  workout?: WorkoutState | null;
}

export interface Activity {
  id: string;
  name: string;
  status: "recording" | "paused" | "interrupted" | "completed" | "incomplete";
  started_at: number;
  duration_seconds: number;
  distance_meters: number;
  elevation_gain_meters: number;
  average_power: number | null;
  maximum_power: number | null;
  normalized_power: number | null;
  variability_index: number | null;
  average_heart_rate: number | null;
  maximum_heart_rate: number | null;
  average_speed: number | null;
  average_cadence: number | null;
  work_kj: number;
  ftp_at_activity: number | null;
  fit_file_path: string | null;
  simulated: boolean;
  sync_status: string | null;
  ftp_estimate?: FtpEstimate | null;
  progress?: { messages: string[] };
}

export interface ActivityRecord {
  elapsed: number;
  power: number | null;
  heart_rate: number | null;
  elevation: number;
}

export interface Dashboard {
  count: number;
  duration_seconds: number;
  distance_meters: number;
  average_power: number | null;
  average_heart_rate: number | null;
  recent: Activity[];
  recent_workouts: { id: string; name: string }[];
  progress?: Progress;
}

export interface Climb {
  id: string;
  route_id: string;
  name: string;
  start_m: number;
  end_m: number;
  best_seconds: number | null;
  achieved_at: number | null;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  earned_at: number | null;
}

export interface Progress {
  xp: number;
  level: number;
  level_xp: number;
  level_span: number;
  rides: number;
  rules: { xp_per_km: number; xp_per_climbed_metre: number; xp_per_workout: number; min_ride_m: number };
  achievements: Achievement[];
  climbs: Climb[];
}

export interface GarminStatus {
  enabled: boolean;
  connected: boolean;
  auto_upload: boolean;
  mfa_pending: boolean;
  pending: number;
  uploaded: number;
  last_error: string | null;
}

export type LiveMessage =
  | ({ type: "telemetry" } & Telemetry)
  | { type: "device_status"; devices: DeviceStatuses }
  | { type: "activity_state"; state: RideStateName; pause_reason: string | null; activity_id: string | null; route_id: string | null; erg: boolean }
  | { type: "warning" | "error" | "notice"; message: string };
