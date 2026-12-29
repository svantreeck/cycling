/**
 * The people on the town's sidewalks, all along the harbor street, round the outside of the square and down the
 * promenade: cheering at the curb, chatting, looking into shop windows, and out walking, some with children. The crowd
 * inside the square is in square.ts, and those at the crosswalks in crossings.ts.
 */
import { lakeD } from '../../game/lakeLoop';
import { lapPos, routeAt } from '../../game/routes';
import type { Person } from '../folk';
import { rng } from '../kit';
import { crowdZones } from '../landmarkPlan';
import type { Outfit } from '../outfits';
import { gatesFor } from '../signs';
import type { Stage } from '../stage';
import { CROSSING_M, onTee, teeOn, type Tee } from '../tee';
import { onCrosswalk } from './crosswalks';

/** A straight length of street. How far out the walls are on its left, and on either side where people walk and where they stand about (m). */
interface Street {
  from: readonly [x: number, z: number];
  to: readonly [x: number, z: number];
  walls: number;
  walk: { left: number; right: number };
  chat: { left?: number; right?: number };
}
export const STREETS: Street[] = [
  { from: [1575, -560], to: [1845, -560], walls: 10, walk: { left: 6, right: 6.4 }, chat: { right: 7.9 } },
  { from: [1845, -560], to: [2180, -560], walls: 10, walk: { left: 6, right: 6.4 }, chat: { right: 7.9 } },
  // round the square, whose own floor begins 6.4 m from the road
  { from: [2214, -610], to: [2286, -610], walls: 11, walk: { left: 6.9, right: 5.75 }, chat: { left: 8.3 } },
  { from: [2300, -596], to: [2300, -524], walls: 11, walk: { left: 6.9, right: 5.75 }, chat: { left: 8.3 } },
  { from: [2286, -510], to: [2214, -510], walls: 11, walk: { left: 6.9, right: 5.75 }, chat: { left: 8.3 } },
  { from: [2200, -494], to: [2200, -290], walls: 11, walk: { left: 6.5, right: 6.6 }, chat: { right: 7.9 } },
  { from: [2200, -290], to: [2200, -96], walls: 11, walk: { left: 6.5, right: 6.6 }, chat: { right: 7.9 } },
];
/** at the curb, behind it, and before a shop window (m) */
const CURB_L = 4.75;
const WINDOW_M = 1.5;
/** there's room for a few people every so often, on either side (m), and somebody there this often */
const EVERY_M = 7;
const SOMEBODY = 0.72;
/** and somebody out for a walk for so much of the street, on either side (m) */
const WALKER_M = 13;
/** lamps stand at the curb this far apart (town.ts), and nobody within this of one, nor of a gate's posts (m) */
const LAMPS = { harbor: 1580, promenade: -480, every: 26, clear: 0.75 };
const GATE_CLEAR_M = 2;
/** nobody stands or walks this near the mouth of a street that leaves this one (m), nor looks into a window this near it, for there are none; and a walk cut short by one is at least this long (m) */
const MOUTH_CLEAR_M = 1.1;
const NO_WINDOWS_M = 8.7;
const SHORT_WALK_M = 8;
const CHILD = 0.68;
/** a few do go past it, by its crosswalk, each party in a lane of its own: how far that is from the middle of this street (m), and who they are. They wait this far off the pavement (m) */
const PAST: [out: number, party: number[]][] = [[6.6, [1.03]], [7.3, [1, CHILD]], [8, [0.95, 1.04]], [8.7, [0.98]]];
const WAIT_M = 0.8;

export function buildStreetLife(stage: Stage) {
  STREETS.forEach((s, i) => stage.people(peopleAlong(stage, s, rng(907 + i * 13)), 80 + i));
}

export function peopleAlong(stage: Pick<Stage, 'side' | 'o'>, { from, to, walls, walk, chat }: Street, rand: () => number): Person[] {
  const { route, lake } = stage.o;
  const tee = teeOn(route);
  const start = lakeD(...from);
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const gates = gatesFor(route);
  const zones = crowdZones(route);
  const people: Person[] = [];
  const heading = (d: number) => {
    const p = routeAt(route, d);
    return Math.atan2(p.dx, p.dz);
  };
  /** the paving is a little lower than the road */
  const spot = (d: number, l: number) => {
    const { x, z } = stage.side(d, l);
    return { x, y: lake.townY - 0.06 + 0.05, z };
  };
  const byLamp = (d: number) => {
    const { x, z } = stage.side(d, 0);
    const past = Math.abs(z + 560) < 1 ? x - LAMPS.harbor : Math.abs(x - 2200) < 1 && z >= LAMPS.promenade - 1 ? z - LAMPS.promenade : NaN;
    const off = ((past % LAMPS.every) + LAMPS.every) % LAMPS.every;
    return Math.min(off, LAMPS.every - off) < LAMPS.clear;
  };
  /** clear of a street that leaves this one, as that to the hills does in the world */
  const clear = (d: number, l: number, off = MOUTH_CLEAR_M) => {
    const { x, z } = stage.side(d, l);
    return !tee || !onTee(tee, x, z, off);
  };
  /** the longest stretch from `a` to `b` that's clear of it */
  const clearWalk = (a: number, b: number, l: number) => {
    let best = [a, a];
    let from: number | null = null;
    for (let d = a; d <= b; d += 0.5) {
      if (!clear(d, l)) from = null;
      else if (d - (from ??= d) > best[1] - best[0]) best = [from, d];
    }
    return best;
  };
  const stands = (d: number, l: number, p: Partial<Person> & { ry: number }, off?: number) => {
    if (onCrosswalk(route, d, 1) || !clear(d, l, off)) return;
    if (Math.abs(l) < 6 && (byLamp(d) || gates.some((g) => Math.abs(lapPos(route, d - g.d + 50) - 50) < GATE_CLEAR_M))) return;
    people.push({ ...spot(d, l), ...p });
  };
  const size = () => (rand() < 0.2 ? CHILD + rand() * 0.1 : 0.94 + rand() * 0.12);
  const wears = (): Outfit | undefined => (rand() < 0.12 ? 'shopper' : undefined);

  for (const side of [-1, 1] as const) {
    const name = side < 0 ? 'left' : 'right';
    const toRoad = (d: number) => heading(d) + (side * Math.PI) / 2;
    for (let a = 2; a < long - 4; a += EVERY_M) {
      const [luck, what, shift] = [rand(), rand(), rand()];
      if (luck > SOMEBODY) continue;
      const d = start + a + shift * 2;
      const crowded = zones.some(([z0, z1]) => lapPos(route, d - z0 + 4) < z1 - z0 + 8);
      const n = 2 + Math.floor(rand() * 2.4);
      if (side < 0 && what < 0.3) {
        // looking into a shop window
        for (let j = 0; j < Math.min(n, 3); j++) stands(d + j * 0.85, -(walls - WINDOW_M), { ry: toRoad(d) + Math.PI + (rand() - 0.5) * 0.7, size: size(), wears: wears() }, NO_WINDOWS_M);
      } else if (chat[name] && what < 0.6) {
        // standing in a ring, talking
        for (let j = 0; j < n; j++) {
          const turn = (j / n) * Math.PI * 2 + shift * 3;
          const [at, l] = [d + Math.cos(turn) * 0.62, side * (chat[name] + Math.sin(turn) * 0.62)];
          const [own, mid] = [stage.side(at, l), stage.side(d, side * chat[name])];
          stands(at, l, { ry: Math.atan2(mid.x - own.x, mid.z - own.z) + (rand() - 0.5) * 0.4, size: size(), wears: wears() });
        }
      } else if (!crowded) {
        // at the curb, to see you go by
        for (let j = 0; j < n; j++) stands(d + j * 0.85, side * (CURB_L + rand() * 0.15), { ry: toRoad(d) + (rand() - 0.5) * 0.5, size: size(), does: 'cheer' });
      }
    }
    for (let i = 0, n = Math.round(long / WALKER_M); i < n; i++) {
      const way = 22 + rand() * 28;
      const a = rand() * (long - way - 2);
      const [speed, phase] = [0.85 + rand() * 0.5, rand() * 100];
      const back = rand() < 0.5;
      // alone, two together, or with a child
      const party = rand() < 0.45 ? [size()] : rand() < 0.6 ? [1, 0.95] : [1, CHILD];
      const own = wears();
      const l = side * walk[name];
      const [w0, w1] = clearWalk(start + a, start + a + way + (party.length - 1) * 0.8, l);
      if (w1 - w0 < SHORT_WALK_M) continue;
      party.forEach((tall, j) => {
        const [d0, d1] = [w0 + j * 0.8, w1 - (party.length - 1 - j) * 0.8];
        people.push({ ...spot(back ? d1 : d0, l), ry: 0, to: spot(back ? d0 : d1, l), speed, phase, size: tall, wears: j ? undefined : own });
      });
    }
  }
  if (tee && tee.from > start && tee.to < start + long)
    for (const [out, party] of PAST) {
      const [d0, d1] = [tee.from - 2 - rand() * 14, tee.to + 2 + rand() * 14];
      const [speed, phase, l] = [1.15 + rand() * 0.25, rand() * 100, tee.sgn * out];
      people.push(...overCrosswalk(tee, party.map((tall, j) => ({ ...spot(d0 + j * 0.8, l), ry: 0, to: spot(d1 + j * 0.8, l), speed, phase, size: tall }))));
    }
  return people;
}

/** People who walk together over the crosswalk of a street: they all wait before it while the rider is coming. */
function overCrosswalk(tee: Tee, party: Person[]): Person[] {
  const STEP = 0.25;
  /** how far they've come wherever one of them is on it */
  const on = party.flatMap(({ x, z, to }) => {
    const [dx, dz] = [to!.x - x, to!.z - z];
    const steps = Math.floor(Math.hypot(dx, dz) / STEP);
    return Array.from({ length: steps }, (_, i) => i).filter((i) => onTee(tee, x + (dx * i) / steps, z + (dz * i) / steps, WAIT_M)).map((i) => i * STEP);
  });
  const { x, z } = tee.street(CROSSING_M);
  return party.map((p) => ({ ...p, yields: { x, z, from: Math.min(...on) - STEP, to: Math.max(...on) + STEP } }));
}
