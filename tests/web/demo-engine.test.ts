import { describe, expect, it } from "vitest";
import type { WorkoutStep } from "../../apps/web/src/api/types";
import {
  ErgController, GradeController, heartZone, NormalizedPower, powerZone, resistingForce, RollingAverage, seededNoise,
  SimulatedRider, stepSpeed, Totals, type RiderParams,
} from "../../apps/web/src/demo/engine";
import { DemoError } from "../../apps/web/src/demo/errors";
import { assumedFtp, flatten, WorkoutExecutor } from "../../apps/web/src/demo/workouts";

const road: RiderParams = { riderWeightKg: 75, bikeWeightKg: 8, crr: 0.004, cda: 0.35, maxSpeedMs: 80 / 3.6 };
const rough: RiderParams = { riderWeightKg: 62.5, bikeWeightKg: 9.5, crr: 0.008, cda: 0.4, maxSpeedMs: 30 / 3.6 };

describe("ride physics, compared with the Python implementation", () => {
  it("resisting force", () => {
    const expected = [3.2558077999999995, 16.9758078, 73.51359313935886, -1.3701865309144452, 146.2173831733671];
    const cases: [number, number, RiderParams][] = [[0, 0, road], [8, 0, road], [5, 8, road], [12, -6, rough], [3, 20, rough]];
    cases.forEach(([speed, grade, params], i) => expect(resistingForce(speed, grade, params)).toBeCloseTo(expected[i], 9));
  });

  it("speed from power, gradient and time", () => {
    const expected = [6.223916650915558, 3.5273506745342393, 13.154851116067972, 13.864278465380519, 6.279403963878264, 4.311486727780693, 3.9202287375750693];
    const cases: [number, number, number, RiderParams, number][] = [
      [0, 200, 0, road, 10],
      [3, 250, 8, road, 20],
      [5, 0, -6, road, 30],
      [10, 900, -3, road, 5],
      [0, 300, 4, rough, 15],
      [7, 120, 12, rough, 2.55],
      [4, -50, 0, road, 1],
    ];
    cases.forEach(([speed, power, grade, params, dt], i) => expect(stepSpeed(speed, power, grade, params, dt)).toBeCloseTo(expected[i], 9));
  });

  it("never exceeds the virtual speed limit and never goes negative", () => {
    expect(stepSpeed(0, 5000, -10, rough, 60)).toBeLessThanOrEqual(rough.maxSpeedMs);
    expect(stepSpeed(0.5, 0, 20, road, 30)).toBe(0);
    expect(stepSpeed(5, Number.NaN, 0, road, 1)).toBeLessThan(5);
  });
});

describe("controllers", () => {
  it("ERG commands match", () => {
    const erg = new ErgController();
    const input: [number, number | null, number][] = [
      [150, null, 0], [150, 120, 0.5], [150, 120, 2], [150, 135, 4], [150, 160, 6], [150, 170, 8], [200, 150, 10], [200, 20, 12], [80, 90, 14], [80, null, 16],
    ];
    expect(input.map(([target, measured, now]) => erg.update(target, measured, now))).toEqual([150, null, 164, 162, 153, 146, 202, null, 82, 80]);
  });

  it("gradient commands match", () => {
    const control = new GradeController();
    const input: [number, number][] = [[0, 0], [4, 0.5], [4, 1.5], [4, 3], [-15, 5], [-15, 6.5], [25, 9], [25, 12], [3.1, 16], [3.3, 20]];
    expect(input.map(([grade, now]) => control.update(grade, now))).toEqual([0, null, 2.1, 3.1, -5.2, -7.7, 12.1, 18.2, 5.1, 3.6]);
  });
});

describe("statistics", () => {
  it("normalized power, average and maximum", () => {
    const power = Array.from({ length: 95 }, (_, i) => 100 + ((i * 37) % 211) + (i % 7) * 11);
    const normalized = new NormalizedPower();
    const totals = new Totals();
    power.forEach((watts) => {
      normalized.addSecond(watts);
      totals.add(watts);
    });
    expect(normalized.value).toBeCloseTo(239.34059099553363, 9);
    expect(totals.average).toBeCloseTo(236.61052631578949, 9);
    expect(totals.maximum).toBe(369);
  });

  it("rolling average over three seconds", () => {
    const window = new RollingAverage(3);
    const seen = [100, 200, 300, 400, 500, 600].map((watts, i) => {
      window.add(i, watts);
      return window.value;
    });
    expect(seen).toEqual([100, 150, 200, 300, 400, 500]);
  });

  it("power and heart rate zones", () => {
    expect([100, 138, 187, 225, 262, 300, 375, 400].map((watts) => powerZone(watts, 250))).toEqual(["Z1", "Z2", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"]);
    expect([100, 120, 140, 160, 180].map((bpm) => heartZone(bpm, 190))).toEqual(["HR1", "HR2", "HR3", "HR4", "HR5"]);
    expect(powerZone(null, 250)).toBeNull();
    expect(heartZone(120, null)).toBeNull();
  });
});

const sweetSpot: WorkoutStep[] = [
  { step_type: "warmup", duration_seconds: 600, distance_meters: null, target_type: "ftp_percent", target_value: 45, target_value_end: 75 },
  {
    step_type: "repeat", repeat_count: 3,
    steps: [
      { step_type: "interval", duration_seconds: 720, distance_meters: null, target_type: "ftp_percent", target_value: 90, target_value_end: null },
      { step_type: "recovery", duration_seconds: 300, distance_meters: null, target_type: "ftp_percent", target_value: 55, target_value_end: null },
    ],
  },
  { step_type: "cooldown", duration_seconds: 420, distance_meters: null, target_type: "ftp_percent", target_value: 60, target_value_end: 40 },
];

describe("workouts", () => {
  it("executor follows the Python executor step by step", () => {
    const executor = new WorkoutExecutor("w", "Sweet Spot", flatten(sweetSpot), 250);
    const expected = [
      [0, 116.25, 570, 0.007352941176470588, "1"], [0, 153.75, 270, 0.08088235294117647, "1"], [1, 225, 720, 0.14705882352941177, "1/3"],
      [1, 225, 620, 0.1715686274509804, "1/3"], [2, 137.5, 270, 0.33088235294117646, "1/3"], [3, 225, 590, 0.42892156862745096, "2/3"],
      [3, 225, 490, 0.4534313725490196, "2/3"], [3, 225, 290, 0.5024509803921569, "2/3"],
    ];
    const seen = [30, 300, 270, 100, 650, 400, 100, 200].map((seconds) => {
      executor.advance(seconds, 0);
      const snapshot = executor.snapshot();
      return [executor.index, executor.targetWatts(), snapshot.remaining_seconds, snapshot.progress, snapshot.step?.label];
    });
    seen.forEach((row, i) => row.forEach((value, j) => (typeof value === "number" ? expect(value).toBeCloseTo(expected[i][j] as number, 9) : expect(value).toBe(expected[i][j]))));
  });

  it("flattens repeats and rejects invalid steps", () => {
    expect(flatten(sweetSpot)).toHaveLength(8);
    expect(() => flatten([])).toThrow(DemoError);
    expect(() => flatten([{ step_type: "steady", duration_seconds: 0, target_type: "none" }])).toThrow(DemoError);
    expect(() => flatten([{ step_type: "steady", duration_seconds: 60, distance_meters: 100, target_type: "none" }])).toThrow(DemoError);
  });

  it("assumes an FTP from body weight like the backend", () => {
    expect(assumedFtp(75)).toBe(150);
    expect(assumedFtp(82.4)).toBe(165);
  });
});

describe("simulated rider", () => {
  it("follows the gradient and the ERG target", () => {
    const rider = new SimulatedRider(() => 0.5);
    rider.basePower = 200;
    const flat = rider.power(0);
    expect(flat).toBeCloseTo(200, 6);
    rider.grade = 5;
    expect(rider.power(0)).toBeCloseTo(230, 6);
    rider.targetPower = 120;
    expect(rider.power(0)).toBeCloseTo(120, 6);
    rider.basePower = 0;
    expect(rider.power(0)).toBe(0);
  });

  it("noise is deterministic for a seed", () => {
    const first = seededNoise(1);
    const second = seededNoise(1);
    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });
});
