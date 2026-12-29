/**
 * The round the yellow plane flies: it rolls down the runway, takes off, turns left over the road ahead of you, comes back
 * on the other side of that, lands, and rolls back to where it began. It's worked out once, in steps. No three.js here.
 */
import { RUNWAY, type Airfield } from './land';

/** where it waits on the runway, and how far that is from the road (m) */
export const WAITS_A = -42;
const MIDDLE_L = (RUNWAY.near + RUNWAY.far) / 2;
/** the way it comes back beside the road, on the left of that, and the ways it turns, by where its half circles begin (m) */
const BACK_L = -125;
const [TURNS_A, RETURNS_A] = [215, -430];
/** it rolls out to here, and goes back over the grass between the runway and the apron (m) */
const LEAVES_A = 92;
const TAXI_L = 80;

/** it lifts off and touches down so far along its way (m), and climbs and comes down so steeply */
export const ROLL_M = 172;
const TOUCHES_A = -62;
const [CLIMB, SINK] = [0.145, 0.12];
/** it leaves the ground, and comes back to it, in a curve this long (m) */
const [LIFTS_M, FLARES_M] = [70, 110];
/** no higher over the runway than this (m) */
export const HIGH_M = 64;
/** the bends in its way up and down are rounded off over so much of it, and those to the side too (m) */
const ROUNDED_M = 46;
const INTO_TURN_M = 34;

/** it speeds up and brakes by so much (m/s²), lifts off at the first of these, flies at the second, and comes in at the third (m/s) */
const [FASTER, BRAKES] = [1.95, 1.75];
export const LIFTS_MS = Math.sqrt(2 * FASTER * ROLL_M);
const [FLIES_MS, LANDS_MS] = [27, 24];
/** on the ground, and where it turns round there (m/s) */
const [TAXI_MS, ROUND_MS] = [6, 3.2];

/** standing on its tail wheel it points up by this much; it lifts that between these speeds (rad, m/s) */
export const SITS = 0.2;
const TAIL_UP = [9, 17];

/** a stretch of its way: straight on so far, or round to the left by a half circle this wide from its middle (m) */
type Leg = { on: number } | { round: number };
const LEGS: Leg[] = [
  { on: TURNS_A - WAITS_A },
  { round: (MIDDLE_L - BACK_L) / 2 },
  { on: TURNS_A - RETURNS_A },
  { round: (MIDDLE_L - BACK_L) / 2 },
  { on: LEAVES_A - RETURNS_A },
  { round: (MIDDLE_L - TAXI_L) / 2 },
  { on: LEAVES_A - WAITS_A },
  { round: (MIDDLE_L - TAXI_L) / 2 },
];
const longOf = (leg: Leg) => ('on' in leg ? leg.on : leg.round * Math.PI);
const LONG_M = LEGS.reduce((sum, leg) => sum + longOf(leg), 0);
/** how far along its way it touches down, leaves the runway, and has turned round there */
const FINAL_M = LEGS.slice(0, 4).reduce((sum, leg) => sum + longOf(leg), 0);
const TOUCHES_M = FINAL_M + TOUCHES_A - RETURNS_A;
const LEAVES_M = FINAL_M + LEAVES_A - RETURNS_A;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Where it is `s` meters along its way: on along the road and out from it, the way it goes there (0 is along the road, and to the left is more), and how sharply it turns left (1/m). */
export function wayAt(s: number) {
  let [a, l, way] = [WAITS_A, MIDDLE_L, 0];
  for (const leg of LEGS) {
    const long = longOf(leg);
    const [m, last] = [Math.min(s, long), s <= long];
    if ('on' in leg) {
      a += Math.cos(way) * m;
      l -= Math.sin(way) * m;
      if (last) return { a, l, way, turns: 0 };
    } else {
      const to = way + m / leg.round;
      a += (Math.sin(to) - Math.sin(way)) * leg.round;
      l += (Math.cos(to) - Math.cos(way)) * leg.round;
      way = to;
      if (last) return { a, l, way, turns: 1 / leg.round };
    }
    s -= long;
  }
  return { a, l, way, turns: 0 };
}

/** the average of `f` from so far before `s` to as far after it */
function evened(f: (s: number) => number, s: number, by: number) {
  let sum = 0;
  for (let i = -4; i <= 4; i++) sum += f(s + (by * i) / 4);
  return sum / 9;
}
/** how high it is `m` meters after it leaves the ground, or before it's back on it */
const rise = (m: number, steep: number, curve: number) => (m <= 0 ? 0 : m < curve ? (steep * m * m) / (2 * curve) : steep * (m - curve / 2));
/** how far over the ground its wheels are (m) */
function highAt(s: number) {
  const [since, until] = [s - ROLL_M, TOUCHES_M - s];
  if (since <= 0 || until <= 0) return 0;
  return evened((s) => Math.min(HIGH_M, rise(s - ROLL_M, CLIMB, LIFTS_M), rise(TOUCHES_M - s, SINK, FLARES_M)), s, Math.min(ROUNDED_M, since * 0.8, until * 0.8));
}

/** how fast it goes there, once it has picked up speed (m/s) */
function speedAt(s: number) {
  if (s < TOUCHES_M) return Math.min(FLIES_MS, LANDS_MS + Math.max(0, TOUCHES_M - s) * 0.02);
  if (s < LEAVES_M) return Math.max(ROUND_MS, Math.sqrt(Math.max(0, LANDS_MS ** 2 - 2 * BRAKES * (s - TOUCHES_M))), Math.min(TAXI_MS, Math.sqrt(ROUND_MS ** 2 + 2 * (LEAVES_M - s))));
  const [round, back] = [LEAVES_M + longOf(LEGS[5]), LONG_M - longOf(LEGS[7])];
  if (s < round) return ROUND_MS;
  // and it comes to a stop
  return s < back ? Math.min(TAXI_MS, ROUND_MS + (s - round) * 0.5, ROUND_MS + (back - s) * 0.5) : Math.max(0.25, Math.min(ROUND_MS, Math.sqrt(2 * 0.8 * (LONG_M - s))));
}

/** Where the plane is, and how it's turned. */
export interface Fix {
  a: number;
  l: number;
  /** how far over the runway's middle its wheels are (m) */
  up: number;
  /** the way it goes: 0 is along the road, and to the left is more (rad); it goes round from there, and never back */
  way: number;
  /** nose up, and leaning to the left (rad) */
  nose: number;
  lean: number;
  /** m/s */
  v: number;
}
const FIELDS = ['a', 'l', 'up', 'way', 'nose', 'lean', 'v'] as const;
/** it's worked out for every so many seconds */
const EVERY_S = 0.1;
/** it doesn't take on another attitude faster than this (rad/s) */
const TIPS = 0.16;

export class Circuit {
  private fixes: Float32Array;
  private n: number;
  /** all of it takes this long (s) */
  readonly seconds: number;

  constructor(field: Pick<Airfield, 'levelAt'>) {
    const all: number[] = [];
    let [s, v, nose] = [0, 0, SITS];
    const middle = field.levelAt(MIDDLE_L);
    while (s < LONG_M) {
      const { a, l, way } = wayAt(s);
      const high = highAt(s);
      const turns = evened((s) => (s < FINAL_M && s > 0 ? wayAt(s).turns : 0), s, INTO_TURN_M);
      // what it would lean by to fly round that bend, as it does, if not quite as much
      const lean = high > 1 ? Math.atan((v * v * turns) / 9.81) * 0.9 * smooth(high / 12) : 0;
      const climbs = Math.atan((highAt(s + 6) - highAt(s - 6)) / 12);
      const sits = SITS * (1 - smooth((v - TAIL_UP[0]) / (TAIL_UP[1] - TAIL_UP[0])));
      // just before it lifts off or touches down its nose is up
      const flares = 0.1 * Math.max(0, 1 - Math.abs(s - ROLL_M) / 40, 1 - Math.abs(s - TOUCHES_M + 10) / 60);
      const wants = high > 0.05 ? climbs * 0.85 + 0.03 + flares : Math.max(sits, flares + 0.02);
      nose += Math.max(-TIPS * EVERY_S, Math.min(TIPS * EVERY_S, wants - nose));
      // the ground isn't level to the side, and nor is what stands on it
      const up = high + (field.levelAt(l) - middle) * (1 - smooth(high / 6));
      all.push(a, l, up, way, nose, lean, v);
      v = Math.min(speedAt(s), v + FASTER * EVERY_S);
      s += v * EVERY_S;
    }
    this.fixes = Float32Array.from(all);
    this.n = all.length / FIELDS.length;
    this.seconds = this.n * EVERY_S;
  }

  /** Where it is so long after it began to roll. Before that, and after all of it, it stands where it waits. */
  at(t: number, to: Fix): Fix {
    const { fixes, n } = this;
    const f = t <= 0 || t >= (n - 1) * EVERY_S ? 0 : t / EVERY_S;
    const i = Math.floor(f);
    const w = FIELDS.length;
    for (let k = 0; k < w; k++) {
      const from = fixes[i * w + k];
      to[FIELDS[k]] = from + (fixes[Math.min(n - 1, i + 1) * w + k] - from) * (f - i);
    }
    return to;
  }
}

/** nothing may stand within so much of it, to either side or below it (m), wherever it's no higher than the last of these */
const CLEAR = { beside: 13, below: 7, under: 45 };
/** The spots it flies low over, every few meters, and how high up something there may reach (m). */
export function lowSpots(field: Airfield) {
  const spots: { x: number; z: number; r: number; top: number }[] = [];
  const ground = field.levelAt(MIDDLE_L);
  for (let s = ROLL_M; s < TOUCHES_M; s += 8) {
    const [{ a, l }, up] = [wayAt(s), highAt(s)];
    if (up > 0 && up < CLEAR.under) spots.push({ ...field.at(a, l), r: CLEAR.beside, top: ground + up - CLEAR.below });
  }
  return spots;
}

/** You're this far from where it lifts off when it does: that far ahead you have it in view (m). */
const AHEAD_M = 128;
const ROLL_S = LIFTS_MS / FASTER;
/** past this it's no use any more, as you'd leave it behind (m) */
const TOO_LATE_M = 60;

/** Is it time for it to go, with someone so far along the road (m from the way to the station), at `v`? */
export function itsTime(a: number, v: number) {
  const lifts = WAITS_A + ROLL_M;
  const from = lifts - AHEAD_M - ROLL_S * Math.max(v, 3);
  return a > from && a < lifts - TOO_LATE_M;
}
