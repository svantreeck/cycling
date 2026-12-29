/**
 * The paths from the road to the doors of the buildings beside it, each paved to suit them: flagstones, cobbles, bricks, a
 * track or stepping stones. In the snow they're dug out, with a low heap along each side. A lamp or two light most of them, or
 * stone lanterns in Jadewater.
 */
import { routeAt, type Route } from '../game/routes';
import { hutDoors } from './ember/heights';
import { bankShare } from './ember/snow';
import type { Facing } from './coverings';
import { gardenGate, stoneLantern, torii } from './jade/parts';
import { jadeWays } from './jade/ways';
import { BOX, CONE4, CYL8, cyl, Kit, pick, rng, shade } from './kit';
import { BOATHOUSE_R, type Boathouse } from './lake/boathouses';
import { avenueSpots, type Placed } from './landmarkPlan';
import { doorOf } from './landmarks';
import { nearestAlong, planPaths, planWalks, type Door, type DoorPath, type Paving } from './pathPlan';
import { RUN_L } from './roadsidePlan';
import { gatesFor } from './signs';
import { SNOW } from './snowline';
import type { Stage, StageBase } from './stage';
import { Sweep, type Place } from './sweep';
import { DIP_FULL_M, type Terrain } from './terrain';

/** clear of water, of a railway, and of the poplars along the road (m) */
const DRY_M = 2.5;
const RAIL_M = 9;
const POPLAR_M = 2.8;

/** Every path of a route. */
export function pathsFor(route: Route, terrain: Terrain, plan: Placed[], boathouses: Boathouse[]): DoorPath[] {
  const { ember, jade, rail } = terrain;
  const doors: (Door & { d: number })[] = plan.flatMap((p) => {
    const door = doorOf(p);
    return door ? [{ ...door, d: p.d }] : [];
  });
  if (ember) doors.push(...hutDoors(route));
  const { doors: jadeDoors, walks } = jade ? jadeWays(jade) : { doors: [], walks: [] };
  doors.push(...jadeDoors);
  for (const { x, z, ry, d } of boathouses) {
    const [dx, dz] = [-Math.sin(ry), -Math.cos(ry)];
    doors.push({ x: x + dx * 1.9, z: z + dz * 1.9, dx, dz, d, paving: 'steps' });
  }
  const poplars = avenueSpots(route).map(({ d, l }) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l, r: POPLAR_M };
  });
  const others = [...plan, ...poplars, ...boathouses.map((b) => ({ ...b, r: BOATHOUSE_R }))];
  const paths = planPaths(route, doors, ember ? bankShare(route, ember) : undefined, (x, z, door) => {
    // a boathouse has its door at the water
    const atDoor = Math.hypot(x - door.x, z - door.z) < 6;
    if ((terrain.water(x, z)?.edge ?? Infinity) < (atDoor ? 0 : DRY_M) || (rail?.nearest(x, z)?.dist ?? Infinity) < RAIL_M) return false;
    return others.every((o) => Math.hypot(o.x - x, o.z - z) > o.r || Math.hypot(o.x - door.x, o.z - door.z) < o.r);
  }, gatesFor(route).map((g) => g.d));
  return [...paths, ...planWalks(route, walks)];
}

const STONES = ['#a39c92', '#948d84', '#b1aaa0', '#8b857c'];
/** flagstones: a row of them every so far, the gaps between, and how far they reach to each side (m) */
const ROW_M = 0.78;
const JOINT_M = 0.07;
const PAVED_M = 0.88;
/** across it from the middle: trodden snow, and what was dug out on either side */
const TRODDEN: [number, number][] = [[-1.15, 0.03], [1.15, 0.03]];
const HEAP: [number, number][] = [[1.05, -0.12], [1.3, 0.34], [1.6, 0.4], [2.25, -0.35]];
const HEAP_TONES = ['#dfe8f7', SNOW, '#e6edfa'];
/** the heaps begin behind the banks the plows left (m from the middle of the road) */
const HEAPS_FROM_M = 9;
const LAMP_EVERY_M = 11;

const EARTH: Facing = { of: 'plaster', color: '#8a7350' };
/** a bed `half` wide, going into the ground at its edges */
const bed = (half: number, up = 0.03): [number, number][] => [[-half - 0.12, -0.45], [-half, up], [half, up], [half + 0.12, -0.45]];
/** paving between curbs, a little higher in the middle for the rain to run off. On a slope one side of a wide one is well over the ground */
const curbed = (half: number, foot = Math.max(0.45, half * 0.35)): [number, number][] => [[-half - 0.2, -foot], [-half - 0.2, 0.12], [-half, 0.12], [-half, 0.04], [0, 0.09], [half, 0.04], [half, 0.12], [half + 0.2, 0.12], [half + 0.2, -foot]];
const CURBED: Partial<Record<Paving, { half: number; top: Facing; curb: string }>> = {
  cobbles: { half: 1.35, top: { of: 'setts', color: '#a59b8c' }, curb: '#a8a093' },
  brick: { half: 1.05, top: { of: 'brick', color: '#b0644a', across: true }, curb: '#c4b9a5' },
  slabs: { half: 1.3, top: { of: 'flags', color: '#b7b0a2' }, curb: '#969083' },
};
/** a cart's wheels: how far out each rut is, and half its width (m) */
const RUT_M = 0.95;
const RUT_HALF_M = 0.34;
const LAMPS: Partial<Record<Paving, boolean>> = { flags: true, cobbles: true, brick: true };
/** Jadewater's lanterns, by its stepping stones too: how big they are, and how far apart along a path, less by a grand one (m) */
const LANTERN = { size: 1.2, every: 13, grand: 6.6 };
/** a red gate over a path is this big beside one over the road */
const TORII_SIZE = 0.62;

export function buildPaths(stage: Stage<StageBase>, paths: DoorPath[]) {
  const { route, terrain, ground, dusk } = stage.o;
  const jade = route.land === 'jade';
  paths.forEach((path, i) => {
    const rand = rng(601 + i * 31);
    const k = new Kit();
    const glow = new Kit();
    const { line, stepM, paving, snow } = path;
    /** the drawn ground, or the verge that lies over it beside the road */
    const over = (x: number, z: number) => {
      const { d, l } = nearestAlong(route, x, z, path.d);
      const y = ground(x, z);
      return Math.abs(l) < DIP_FULL_M ? Math.max(y, terrain.vergeAt(d, l)) : y;
    };
    /** along the path, or `off` to its right: level across for `half` each way, on the highest of what's under it */
    const along = (half: number, off = 0) => {
      const high = line.map(({ x, z, dx, dz }) => Math.max(...[off - half, off, off + half].map((l) => over(x - dz * l, z + dx * l))));
      return (s: number) => {
        const f = Math.min(line.length - 1.001, Math.max(0, s / stepM));
        const j = Math.floor(f);
        const [a, b, t] = [line[j], line[j + 1], f - j];
        return { x: a.x + (b.x - a.x) * t, y: high[j] + (high[j + 1] - high[j]) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz };
      };
    };
    const long = (line.length - 1) * stepM;
    const at = along(path.half ?? 1);
    const sweep = new Sweep({ at });

    if (snow) {
      sweep.carry(0, long, TRODDEN, [{ of: 'snow', color: '#cbd8ec' }], stepM);
      // the heaps come up out of the snow at one end and go back into it at the other
      const [from, to] = [HEAPS_FROM_M - path.fromM, long - 0.8];
      const steps = Math.ceil(to - from);
      for (const side of [-1, 1]) {
        let last: Place[] | null = null;
        for (let n = 0; n <= steps; n++) {
          const s = from + ((to - from) * n) / steps;
          const up = Math.min(1, n / 2, (steps - n) / 2);
          const row = HEAP.map(([l, h]) => sweep.point(s, l * side, at(s).y + (h + 0.35) * up - 0.35));
          if (last) for (let j = 0; j + 1 < row.length; j++) sweep.face(last[j], row[j], last[j + 1], row[j + 1], { of: 'snow', color: HEAP_TONES[j] });
          last = row;
        }
      }
    }

    const curbedAs = CURBED[paving] && { ...CURBED[paving], ...(path.half && { half: path.half }) };
    if (curbedAs) {
      const { half, top, curb } = curbedAs;
      sweep.carry(0, long, curbed(half), [shade(curb, 0.8), curb, shade(curb, 0.7), top, top, shade(curb, 0.7), curb, shade(curb, 0.8)], 0.5);
    } else if (paving === 'track') {
      // each wheel's rut lies on the ground by itself, with the grass between them left as it is
      for (const e of [-1, 1]) {
        const rut = new Sweep({ at: along(RUT_HALF_M, e * RUT_M) });
        rut.carry(0, long, bed(RUT_HALF_M).map(([l, up]) => [l + e * RUT_M, up]), [EARTH], 0.5);
        stage.put(rut.build(stage.solid), { casts: false });
      }
    } else if (paving === 'steps') {
      // where feet have worn the grass away, with stones to step on
      sweep.carry(0, long, bed(0.5), [EARTH], 0.5);
      for (let s = 0.5; s < long; s += 0.8 + rand() * 0.1) {
        const p = at(s);
        const l = (rand() - 0.5) * 0.25;
        k.add(cyl(7, 0.92), pick(rand, STONES), { x: p.x - p.dz * l, y: p.y - 0.2, z: p.z + p.dx * l, ry: rand() * 6, sx: 0.62 + rand() * 0.2, sy: 0.28, sz: 0.5 + rand() * 0.16 });
      }
    } else {
      if (!snow) sweep.carry(0, long, bed(PAVED_M + 0.12), [EARTH], 0.5);
      // two or three flagstones across, split somewhere else in each row: a single one across looks like a railway's sleepers
      for (let s = 0.4; s < long; s += ROW_M) {
        const p = at(s);
        const half = PAVED_M + rand() * 0.14;
        // lying with the slope
        const [p0, p1] = [at(s - ROW_M / 2), at(s + ROW_M / 2)];
        k.push(p.x, p.y, p.z, Math.atan2(p.dx, p.dz), -Math.atan2(p1.y - p0.y, ROW_M));
        const splits = rand() < 0.4 ? [-0.38 + rand() * 0.2, 0.2 + rand() * 0.2] : [(rand() - 0.5) * 0.7];
        const ends = [-half, ...splits, half];
        for (let j = 1; j < ends.length; j++) {
          const [l, wide] = [(ends[j - 1] + ends[j]) / 2, ends[j] - ends[j - 1]];
          k.add(BOX, pick(rand, STONES), { x: l, y: -0.36, ry: (rand() - 0.5) * 0.06, sx: wide - JOINT_M, sy: 0.43 + rand() * 0.025, sz: ROW_M - JOINT_M });
        }
        k.pop();
      }
    }
    stage.put(sweep.build(stage.solid), { casts: snow });
    if (path.round) paved(stage, path.round, over, CURBED[paving] ?? CURBED.cobbles!);

    // lamps, first one side and then the other, the last of them a few steps from the door
    const beside = curbedAs ? curbedAs.half + 0.55 : 1.55;
    if (path.gate) {
      // in line with the fences along the road
      const p = at(RUN_L - path.fromM);
      const red = path.gate === 'torii';
      k.push(p.x, over(p.x, p.z), p.z, Math.atan2(p.dx, p.dz), 0, red ? TORII_SIZE : 1);
      if (red) torii(k, (2 * beside + 0.4) / TORII_SIZE, 6.2);
      else gardenGate(k, 2 * beside - 0.2);
      k.pop();
    }
    if (jade && paving !== 'track' && !path.inner) {
      const both = new Set([k, dusk ? glow : k]);
      for (let s = long - (path.dark ?? 2.6), side = 1; s > HEAPS_FROM_M - path.fromM; s -= path.grand ? LANTERN.grand : LANTERN.every, side = -side)
        for (const e of path.grand ? [-1, 1] : [side]) {
          const p = at(s);
          const l = e * (beside + 0.3);
          const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
          both.forEach((kit) => kit.push(x, over(x, z), z, 0, 0, LANTERN.size));
          stoneLantern(k, dusk ? glow : k, dusk);
          both.forEach((kit) => kit.pop());
        }
    } else if (LAMPS[paving] && !path.inner)
      for (let s = long - 3.4, side = 1; s > HEAPS_FROM_M - path.fromM; s -= LAMP_EVERY_M, side = -side) {
        const p = at(s);
        const [x, z] = [p.x - p.dz * beside * side, p.z + p.dx * beside * side];
        k.add(CYL8, '#2b2e36', { x, y: p.y - 0.4, z, sx: 0.11, sy: 2.6, sz: 0.11 });
        (dusk ? glow : k).add(BOX, dusk ? '#ffdc94' : '#e9e4d2', { x, y: p.y + 2.2, z, sx: 0.3, sy: 0.38, sz: 0.3 });
        if (dusk) glow.lamp(x, p.y + 2.39, z, { color: '#ffdc94', reach: 8, pool: 5 });
        k.add(CONE4, '#2b2e36', { x, y: p.y + 2.56, z, ry: Math.PI / 4, sx: 0.56, sy: 0.26, sz: 0.56 });
      }
    stage.put(k.build(stage.closed));
    stage.putLights(glow.build(stage.glow));
  });
}

/** A paved round with a curb, in rings that follow the ground. */
function paved(stage: Stage<StageBase>, { x, z, r }: { x: number; z: number; r: number }, over: (x: number, z: number) => number, { top, curb }: { top: Facing; curb: string }) {
  // a line round its middle, so that the cobbles are laid in rings
  const N = 28;
  const turn = (Math.PI * 2 * r) / N;
  const a = (s: number) => (s / turn / N) * Math.PI * 2;
  const sweep = new Sweep({ at: (s) => ({ x, y: 0, z, dx: Math.cos(a(s)), dz: Math.sin(a(s)) }) });
  const RINGS = [0.3, r / 2, r];
  const rows = Array.from({ length: N + 1 }, (_, i) => {
    const s = i * turn;
    const at = (l: number, up: number) => {
      const p = sweep.point(s, l, 0);
      p.y = over(p.x, p.z) + up;
      return p;
    };
    return [...RINGS.map((l) => at(l, 0.08)), at(r, 0.14), at(r + 0.2, 0.14), at(r + 0.2, -0.45)];
  });
  const sides = [top, top, shade(curb, 0.7), curb, shade(curb, 0.8)];
  for (let i = 0; i < N; i++) for (let j = 0; j < sides.length; j++) sweep.face(rows[i][j], rows[i + 1][j], rows[i][j + 1], rows[i + 1][j + 1], sides[j] as Facing);
  stage.put(sweep.build(stage.solid), { casts: false });
}
