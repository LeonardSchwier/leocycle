export interface Effort {
  speed: number;
  grade: number;
  power: number;
}

export interface Posture {
  aero: number;
  upright: number;
  standing: number;
}

export interface PostureState {
  now: Posture;
  towards: Posture;
  standing: boolean;
}

export const SEATED: Posture = { aero: 0, upright: 0, standing: 0 };

const RATE = 4;

function ramp(value: number, from: number, to: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

export function standsUp(effort: Effort, standing: boolean): boolean {
  const { speed, grade, power } = effort;
  if (speed < 1) return false;
  if (standing) return grade >= 7 || (power >= 330 && speed < 6);
  return grade >= 9 || (power >= 400 && speed < 5);
}

export function postureTarget(effort: Effort, standing: boolean): Posture {
  if (standsUp(effort, standing)) return { aero: 0, upright: 0, standing: 1 };
  const { speed, grade } = effort;
  const climbing = ramp(grade, 2, 5);
  const aero = Math.max(ramp(speed, 8.5, 13), ramp(-grade, 2, 5)) * (1 - climbing);
  const upright = Math.max(climbing, 1 - ramp(speed, 2.5, 5.5)) * (1 - aero);
  return { aero, upright, standing: 0 };
}

function approach(from: Posture, to: Posture, share: number): Posture {
  return {
    aero: from.aero + (to.aero - from.aero) * share,
    upright: from.upright + (to.upright - from.upright) * share,
    standing: from.standing + (to.standing - from.standing) * share,
  };
}

export function settle(state: PostureState, effort: Effort, seconds: number): PostureState {
  const standing = standsUp(effort, state.standing);
  const target = postureTarget(effort, state.standing);
  const share = 1 - Math.exp(-Math.max(seconds, 0) * RATE);
  const towards = approach(state.towards, target, share);
  return { now: approach(state.now, towards, share), towards, standing };
}

export function seated(): PostureState {
  return { now: { ...SEATED }, towards: { ...SEATED }, standing: false };
}
