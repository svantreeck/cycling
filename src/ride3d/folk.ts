/**
 * People (weeble.ts) in one place, like the square or the beach. Only those who do something, near enough to see it, are
 * moved.
 */
import * as THREE from 'three/webgpu';
import { pick, rng } from './kit';
import { WIDE } from './egg';
import type { Outfit } from './outfits';
import { TALL_M, Weebles } from './weeble';

const SHIRTS = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#f6f1e4', '#8a4fb0', '#f08a3c', '#2fb0a8', '#e87aa4', '#39435c'];

/** they move while the rider is within this of the middle of them, and are drawn within the second (m) */
export const MOVE_M = 360;
export const SEE_M = 900;
/** someone cheers when the rider is this close (m) */
const CHEER_M = 45;
/** nobody steps onto a crosswalk with the rider this near it, or coming and within the second (m) */
export const YIELD_M = [25, 150];

export interface Person {
  x: number;
  y: number;
  z: number;
  /** which way they face: 0 is +z */
  ry: number;
  /** on their feet, unless it says so */
  pose?: 'sit' | 'lie' | 'swim';
  /** strolls to here and back */
  to?: { x: number; y: number; z: number };
  /** and on the way goes over a crosswalk, whose middle is at `x`, `z`: from here to here (m from where they start). They wait before it while the rider is coming */
  yields?: { x: number; z: number; from: number; to: number };
  /** strolls round a circle */
  round?: { x: number; z: number; r: number; dir: 1 | -1 };
  /** how high the ground is along that way, or the one across the road, at even steps from one end to the other (or once round, from +x), if it isn't level */
  ups?: number[];
  /** crosses the road to here while the rider is still coming: sets out with them `from` meters off, and is over `long` meters later */
  over?: { x: number; y: number; z: number; from: number; long: number };
  /** goes down a slide in `secs`, again after `every`, resting at the end of it in between */
  slide?: { path: { x: number; y: number; z: number }[]; secs: number; every: number };
  /** jumps about, or cheers when the rider comes by */
  does?: 'jump' | 'cheer';
  /** 1 for a grown-up */
  size?: number;
  /** m/s */
  speed?: number;
  /** how far into their walk they start (s): those with the same one and the same way to go keep together */
  phase?: number;
  shirt?: string;
  /** what they wear for their work */
  wears?: Outfit;
}

/** how high it is a share `f` of the way along */
function upAt(ups: number[], f: number) {
  const at = f * (ups.length - 1);
  const i = Math.min(ups.length - 2, Math.floor(at));
  return ups[i] + (ups[i + 1] - ups[i]) * (at - i);
}

/** someone who may have to wait on their way: how far into it they are (s), when that was, how far off the rider was, and whether they stand still */
interface Pace {
  t: number;
  at: number;
  away: number;
  coming: boolean;
  still: boolean;
}

/** how far up someone who cheers is, and how far over they lean */
const cheering = (t: number) => [Math.max(0, Math.sin(t * 7)) * 0.28, Math.sin(t * 3.5) * 0.22];

const moves = (p: Person) => !!(p.to || p.round || p.over || p.slide || p.does || p.pose === 'swim');

export class Folk {
  readonly people: Person[];
  private weebles: Weebles;
  /** those who move, and how far into it each one starts (s) */
  private movers: number[];
  private phase: number[];
  /** how far over the road those who cross are, 0…1, and whether they're on their way back */
  private over = new Map<Person, { f: number; back: boolean }>();
  private paces = new Map<Person, Pace>();
  private center = new THREE.Vector3();

  constructor(
    people: Person[],
    seed: number,
    private see = { move: MOVE_M, draw: SEE_M },
  ) {
    const rand = rng(seed);
    const n = people.length;
    // every other one first, so that drawing only the first half thins them out everywhere
    this.people = [...people.filter((_, i) => i % 2 === 0), ...people.filter((_, i) => i % 2)];
    this.phase = this.people.map((p) => ((r) => p.phase ?? r)(rand() * 100));
    this.movers = this.people.flatMap((p, i) => (moves(p) ? [i] : []));
    this.weebles = new Weebles(this.people.map((p) => p.shirt ?? pick(rand, SHIRTS)), seed + 1, this.people.map((p) => p.wears));
    // where they walk, for the test that keeps them off the roads
    this.weebles.group.userData.folk = this;
    this.people.forEach((p, i) => {
      this.center.x += p.x / n;
      this.center.z += p.z / n;
      this.place(i, this.phase[i], Infinity);
    });
  }

  get group() {
    return this.weebles.group;
  }

  /** half of them go home */
  setLow() {
    this.weebles.count = Math.ceil(this.people.length / 2);
    this.movers = this.movers.filter((i) => i < this.count);
  }

  /** how many are drawn */
  get count() {
    return this.weebles.count;
  }

  /** `x`, `z` is where the rider is. Says how many were moved. */
  update(time: number, x: number, z: number) {
    const far = Math.hypot(x - this.center.x, z - this.center.z);
    this.group.visible = far < this.see.draw;
    if (far > this.see.move) return 0;
    for (const i of this.movers) {
      const p = this.people[i];
      const t = p.yields ? this.paced(p, time, this.phase[i], x, z) : time + this.phase[i];
      this.place(i, t, Math.hypot(p.x - x, p.z - z));
    }
    return this.movers.length;
  }

  /** How far along the way to where they turn round someone is after `t` seconds, and whether they're on their way back. */
  private gone({ x, z, to, speed = 1.2 }: Person, t: number) {
    const u = ((t * speed) / Math.hypot(to!.x - x, to!.z - z)) % 2;
    return u < 1 ? { f: u, back: false } : { f: 2 - u, back: true };
  }

  /** How far into their walk (s) someone is who waits at a crosswalk for the rider, at `x`, `z`, to go by. Those who walk together all stop at once. */
  private paced(p: Person, time: number, phase: number, x: number, z: number) {
    const { yields, to } = p;
    const away = Math.hypot(yields!.x - x, yields!.z - z);
    const pace = this.paces.get(p) ?? { t: time + phase, at: time, away, coming: true, still: false };
    this.paces.set(p, pace);
    const long = Math.hypot(to!.x - p.x, to!.z - p.z);
    const on = (t: number) => {
      const m = this.gone(p, t).f * long;
      return m > yields!.from && m < yields!.to;
    };
    const next = pace.t + time - pace.at;
    if (away !== pace.away) pace.coming = away < pace.away;
    pace.still = (away < YIELD_M[0] || (pace.coming && away < YIELD_M[1])) && on(next) && !on(pace.t);
    if (!pace.still) pace.t = next;
    [pace.at, pace.away] = [time, away];
    return pace.t;
  }

  /** where someone is after `t` seconds with the rider `away` meters off, which way they face, and how far they've rocked over */
  private spot(p: Person, t: number, away: number) {
    const near = away < CHEER_M;
    const speed = p.speed ?? 1.2;
    // they walk by rocking from side to side
    const roll = Math.sin(t * 6) * 0.13;
    const step = Math.abs(Math.sin(t * 6)) * 0.05;
    if (p.to) {
      // there and back, turning at each end
      const { f, back } = this.gone(p, t);
      const ry = Math.atan2(p.to.x - p.x, p.to.z - p.z) + (back ? Math.PI : 0);
      const pace = this.paces.get(p);
      // while they wait they cheer, like everyone else at the curb
      const [up, over] = !pace?.still ? [step, roll] : pace.away < CHEER_M ? cheering(pace.at + p.x + p.z) : [0, 0];
      return { x: p.x + (p.to.x - p.x) * f, y: (p.ups ? upAt(p.ups, f) : p.y + (p.to.y - p.y) * f) + up, z: p.z + (p.to.z - p.z) * f, ry, roll: over };
    }
    if (p.round) {
      const { x, z, r, dir } = p.round;
      const a = ((t * speed) / r) * dir;
      const turn = a / (Math.PI * 2);
      return { x: x + Math.cos(a) * r, y: (p.ups ? upAt(p.ups, turn - Math.floor(turn)) : p.y) + step, z: z + Math.sin(a) * r, ry: Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), roll };
    }
    if (p.over) {
      const { x, y, z, from, long } = p.over;
      const f = Math.min(1, Math.max(0, (from - away) / long));
      const was = this.over.get(p) ?? { f: 0, back: true };
      const back = f === was.f ? was.back : f < was.f;
      this.over.set(p, { f, back });
      const walking = f > 0 && f < 1;
      // once there, they turn round to see you go by
      const out = Math.atan2(x - p.x, z - p.z);
      return { x: p.x + (x - p.x) * f, y: (p.ups ? upAt(p.ups, f) : p.y + (y - p.y) * f) + (walking ? step : 0), z: p.z + (z - p.z) * f, ry: out + ((walking ? back : f === 1) ? Math.PI : 0), roll: walking ? roll : 0 };
    }
    if (p.slide) {
      const { path, secs, every } = p.slide;
      const u = Math.min(1, (t % every) / secs) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(u));
      const [a, b] = [path[i], path[i + 1]];
      const at = (n: number, m: number) => n + (m - n) * (u - i);
      return { x: at(a.x, b.x), y: at(a.y, b.y), z: at(a.z, b.z), ry: Math.atan2(b.x - a.x, b.z - a.z), roll: 0 };
    }
    let up = 0;
    let sway = 0;
    if (p.does === 'jump') [up, sway] = [Math.max(0, Math.sin(t * 4)) * 0.5, Math.sin(t * 2) * 0.16];
    if (p.does === 'cheer' && near) [up, sway] = cheering(t);
    if (p.pose === 'swim') up = Math.sin(t * 1.6) * 0.09 - 0.1;
    return { x: p.x, y: p.y + up, z: p.z, ry: p.ry, roll: sway };
  }

  private place(i: number, t: number, away: number) {
    const person = this.people[i];
    const { x, y, z, ry, roll } = this.spot(person, t, away);
    const tall = TALL_M * (person.size ?? 1);
    if (person.pose === 'lie') {
      // on their back, head at x, z and the rest the way they face
      const [long, down] = [tall * 0.9, tall * 0.7];
      this.weebles.place(i, x + Math.sin(ry) * down, y + WIDE * long, z + Math.cos(ry) * down, { ry, tall: long, tip: -Math.PI / 2 });
      return;
    }
    if (person.pose === 'sit') this.weebles.place(i, x, y - 0.05, z, { ry, tall: tall * 0.75 });
    // up to the arms in water
    else if (person.pose === 'swim') this.weebles.place(i, x, y - tall * 0.42, z, { ry, tall });
    else this.weebles.place(i, x, y - 0.05, z, { ry, tall, roll });
  }
}
