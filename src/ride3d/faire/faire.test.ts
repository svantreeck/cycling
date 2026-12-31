import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import type { Person } from '../folk';
import { Kit, rng } from '../kit';
import { makeRoom, offFrom, planLandmarks } from '../landmarkPlan';
import type { Area } from '../lot';
import { planLanes } from '../pathPlan';
import { Pumpkins } from '../pumpkin';
import { gridHeightAt, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { alongRoad, WorldTerrain } from '../worldTerrain';
import { castle } from './castle';
import { Cloth } from './cloth';
import { arch, board, giftShop } from './entrance';
import { DANCE, green, LANES, MAYPOLE, ribbons, STAGE, TARGET, TAVERN } from './green';
import { charger } from './horse';
import { ARCH, CRAG, GATE, LISTS, MEADOW, RANGE, SHOP, WAY_UP } from './land';
import { lists, SEATS, STAND, type Put } from './lists';
import { stall, STALLS } from './market';
import { paddock } from './paddock';
import { campers, peopleAt } from './people';
import { STANDS } from './places';
import type { FaireKits } from './props';
import { BARRIER, goneAt, itsTime, MEET_S, RIDE_S, wayAt, type Fix } from './tilt';
import { Volley } from './volley';
import { castleWay } from './ways';

// signs are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const { route } = worldRoads().roads.valley;
const terrain = alongRoad(new WorldTerrain(), 'valley');
const faire = terrain.faire!;
const plan = planLandmarks(route, terrain);
makeRoom(terrain, plan);
const [fair, keep, camp] = (['faire', 'castle', 'paddock'] as const).map((kind) => plan.find((p) => p.kind === kind)!);
const mid = faire.on(camp.x, camp.z);
const grid = terrainGrid(terrain, GRID_HIGH_M);
const ground = (x: number, z: number) => gridHeightAt(grid, x, z);
const up = (a: number, l: number) => {
  const { x, z } = faire.at(a, l);
  return ground(x, z);
};
const within = ({ a, l }: { a: number; l: number }, o: Area, by = 0) => a > o.from - by && a < o.to + by && l > o.near - by && l < o.far + by;

it('lies along a straight stretch of road, clear of all else, with the castle over it', () => {
  for (let a = MEADOW.from; a <= 180; a += 10) {
    const p = routeAt(route, faire.d + a);
    expect(Math.abs(faire.on(p.x, p.z).l), `${a}`).toBeLessThan(0.7);
  }
  for (const p of plan) if (p !== fair && p !== keep) for (const o of [fair, keep]) expect(offFrom(o, p.x, p.z), p.kind).toBeGreaterThan(p.r);
  for (const o of [LISTS, RANGE]) expect(within({ a: o.from, l: o.near }, MEADOW) && within({ a: o.to, l: o.far }, MEADOW)).toBe(true);
  for (const o of [ARCH, SHOP, STAND, MAYPOLE, STAGE, TAVERN, ...STANDS]) expect(within(o, MEADOW, -2)).toBe(true);
  // the camp is what comes just before it
  expect(mid.a + camp.r).toBeLessThan(MEADOW.from);
  expect(mid.a).toBeGreaterThan(MEADOW.from - 40);
  expect(keep.y - routeAt(route, keep.d).y).toBeGreaterThan(14);
});

it.each([GRID_HIGH_M, GRID_LOW_M])('has a meadow that rises gently from the road, and level ground for the castle (a %i m mesh)', (step) => {
  const drawn = terrainGrid(terrain, step);
  const at = (a: number, l: number) => {
    const { x, z } = faire.at(a, l);
    return gridHeightAt(drawn, x, z);
  };
  for (let l = 18; l < MEADOW.far - 10; l += 6)
    for (let a = MEADOW.from + 4; a < MEADOW.to - 10; a += 9) {
      if (faire.offCrag(a, l) < 16) continue;
      expect(Math.abs(at(a, l) - faire.levelAt(l, a)), `${a} ${l}`).toBeLessThan(0.8);
      for (const [b, m] of [[a + 6, l], [a, l + 6]]) if (faire.offCrag(b, m) > 16) expect(Math.abs(at(b, m) - at(a, l)) / 6, `${a} ${l}`).toBeLessThan(0.1);
    }
  for (let a = CRAG.a - CRAG.long; a <= CRAG.a + CRAG.long; a += 7) for (let l = CRAG.l - CRAG.deep; l <= CRAG.l + CRAG.deep; l += 5) if (faire.offCrag(a, l) < -2) expect(Math.abs(at(a, l) - faire.top), `${a} ${l}`).toBeLessThan(0.12);
});

it('has a way up to the gate that people can walk', () => {
  const [path] = planLanes(route, [castleWay(faire)]);
  const ends = path.line.map(({ x, z }) => faire.on(x, z));
  expect(Math.hypot(ends[0].a - WAY_UP[0][0], ends[0].l - WAY_UP[0][1])).toBeLessThan(0.5);
  expect(Math.hypot(ends.at(-1)!.a - GATE.a, ends.at(-1)!.l - GATE.l)).toBeLessThan(0.5);
  const heights = path.line.map(({ x, z }) => ground(x, z));
  const steps = Math.round(6 / path.stepM);
  for (let i = steps; i < heights.length; i++) expect((heights[i] - heights[i - steps]) / 6, `${ends[i].a.toFixed()} ${ends[i].l.toFixed()}`).toBeLessThan(0.27);
  expect(heights.at(-1)!).toBeCloseTo(faire.top, 0);
});

describe('the knights', () => {
  const [one, two] = [{} as Fix, {} as Fix];
  const times = Array.from({ length: Math.ceil(RIDE_S * 20) }, (_, i) => i / 20);

  it('meet in the middle, a lance apart, and never touch', () => {
    for (const t of times) {
      wayAt(goneAt(t), false, one);
      wayAt(goneAt(t), true, two);
      for (const f of [one, two]) {
        expect(within(f, LISTS, -1), `${t}`).toBe(true);
        if (f.a > BARRIER.from && f.a < BARRIER.to) expect(Math.abs(f.l - BARRIER.l), `${t}`).toBeGreaterThan(1.1);
      }
      expect(Math.hypot(one.a - two.a, one.l - two.l), `${t}`).toBeGreaterThan(2.3);
    }
    wayAt(goneAt(MEET_S), false, one);
    wayAt(goneAt(MEET_S), true, two);
    expect(Math.abs(one.a - two.a)).toBeLessThan(1);
  });

  it('go smoothly, and end where the other began', () => {
    const before = {} as Fix;
    for (const t of times.slice(1)) {
      wayAt(goneAt(t - 0.05), false, before);
      wayAt(goneAt(t), false, one);
      expect(Math.hypot(one.a - before.a, one.l - before.l)).toBeLessThan(0.05 * 10);
      expect(Math.abs(one.way - before.way)).toBeLessThan(0.12);
    }
    wayAt(goneAt(RIDE_S), false, one);
    wayAt(goneAt(0), true, two);
    expect(Math.hypot(one.a - two.a, one.l - two.l)).toBeLessThan(0.3);
    expect(Math.abs(one.way - two.way)).toBeLessThan(0.15);
  });

  it.each([4, 7, 10, 14])('meet ahead of someone who comes by at %i m/s, near enough to see', (v) => {
    // they've rested for long, or have only just come to stand as the rider comes into sight
    for (const rested of [60, 1]) {
      let [a, rests, met] = [-400, rested, 0];
      for (let riding = -1; a < 200; a += v / 30) {
        if (riding < 0) {
          rests += 1 / 30;
          if (itsTime(rests, a, v)) [riding, rests] = [0, 0];
        } else {
          riding += 1 / 30;
          const ahead = (LISTS.from + LISTS.to) / 2 - a;
          if (Math.abs(riding - MEET_S) < 0.017 && ahead > 12 && ahead < 60) met++;
          if (riding >= RIDE_S) riding = -1;
        }
      }
      expect(met, `rested ${rested} s`).toBeGreaterThan(0);
    }
  });
});

it('nobody stands where arrows fly, and they stick in their own target', () => {
  const { mesh } = new Volley(faire, new THREE.MeshLambertMaterial(), ground);
  const volley = new Volley(faire, new THREE.MeshLambertMaterial(), ground);
  const [m, p] = [new THREE.Matrix4(), new THREE.Vector3()];
  let [flying, sticking] = [0, 0];
  for (let t = 0; t < 45; t += 0.1) {
    volley.update(t);
    for (let i = 0; i < mesh.count; i++) {
      volley.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const { a, l } = faire.on(p.x, p.z);
      const over = p.y - ground(p.x, p.z);
      if (over < 0) continue;
      const lane = LANES[Math.floor(i / 3)];
      expect(Math.abs(l - lane)).toBeLessThan(TARGET.r);
      expect(over).toBeLessThan(3.2);
      if (a > RANGE.to - 0.5) {
        expect(Math.hypot(l - lane, over - TARGET.y)).toBeLessThan(TARGET.r + 0.1);
        sticking++;
      } else flying++;
    }
  }
  expect(flying).toBeGreaterThan(50);
  expect(sticking).toBeGreaterThan(500);
  for (const o of everyone) for (const q of walk(o)) expect(within(q, { from: RANGE.from + 0.8, to: RANGE.to + 4, near: LANES[0] - 1.5, far: LANES[3] + 1.5 }), `${q.a.toFixed()} ${q.l.toFixed()}`).toBe(false);
});

/** where someone is on their way, in the faire's frame */
const walk = (p: Person) => {
  const n = p.to ? 20 : 0;
  return Array.from({ length: n + 1 }, (_, i) => faire.on(p.x + ((p.to?.x ?? p.x) - p.x) * (i / (n || 1)), p.z + ((p.to?.z ?? p.z) - p.z) * (i / (n || 1))));
};
const everyone = [...peopleAt(faire, ground).flat(), ...campers(faire, ground, mid)];

it('has many people, each on something, and none in another', () => {
  expect(everyone.length).toBeGreaterThan(90);
  const still = everyone.filter((p) => !p.to && !p.round).map((p) => ({ ...p, ...faire.on(p.x, p.z), over: p.y - ground(p.x, p.z) }));
  for (const p of still) {
    const raised = p.pose === 'sit' || Math.abs(p.a - STAND.a) < STAND.w / 2 || Math.hypot(p.a - STAGE.a, p.l - STAGE.l) < 3;
    expect(p.over, `${p.a.toFixed(1)} ${p.l.toFixed(1)}`).toBeGreaterThanOrEqual(-0.02);
    expect(p.over, `${p.a.toFixed(1)} ${p.l.toFixed(1)}`).toBeLessThan(raised ? 3.2 : 0.06);
  }
  still.forEach((p, i) => still.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.a.toFixed(1)} ${p.l.toFixed(1)}`).toBeGreaterThan(0.6)));
  expect(new Set(SEATS.map((s) => `${s.x} ${s.z}`)).size).toBe(SEATS.length);
});

it('keeps them out of the lists, off the road, and the dance clear', () => {
  for (const p of everyone) {
    if (p.round) continue;
    for (const q of walk(p)) {
      const where = `${q.a.toFixed(1)} ${q.l.toFixed(1)}`;
      expect(q.l, where).toBeGreaterThan(8);
      expect(within(q, { ...LISTS, near: LISTS.near + 0.3, far: LISTS.far - 0.3 }), where).toBe(false);
      expect(Math.hypot(q.a - MAYPOLE.a, q.l - MAYPOLE.l), where).toBeGreaterThan(DANCE.r + 0.7);
    }
  }
});

it('is built of sound shapes, and not too many', () => {
  const kits = { c: new Kit(), k: new Kit(), fine: new Kit(), lit: new Kit(), signs: new Kit(), cloth: new Cloth(), crop: new Pumpkins() } satisfies FaireKits;
  const [round, cones] = [new Kit(), new Kit()];
  const all = [kits.c, kits.k, kits.fine, kits.lit, kits.signs, round, cones];
  const at = (a: number, l: number) => {
    const { x, z } = faire.at(a, l);
    return new THREE.Vector3(x, up(a, l), z);
  };
  const put: Put = (a, l, way, draw) => {
    const { x, y, z } = at(a, l);
    all.forEach((kit) => kit.push(x, y, z, faire.facing + way));
    draw();
    all.forEach((kit) => kit.pop());
  };
  const rand = rng(1);
  castle({ ...kits, round, cones }, true);
  put(0, 9.5, 0, () => board(kits, true));
  put(ARCH.a, ARCH.l, 0, () => arch(kits));
  put(SHOP.a, SHOP.l, SHOP.way, () => giftShop(kits, true));
  lists(kits, put, at, true);
  green(kits, put, at, true);
  for (const { of, a, l, way } of STANDS) put(a, l, way, () => stall(kits, STALLS[of], true, rand));
  paddock(kits, mid, put, at, rand);
  charger(kits.k, { coat: '#888888', a: '#ff0000', b: '#00ff00', trim: '#0000ff' });
  // whatever moved into a frame of its own has moved back out
  for (const kit of all) expect(kit.frame.equals(new THREE.Matrix4())).toBe(true);
  let tris = 0;
  for (const kit of [...all, kits.crop, ribbons()])
    kit.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.traverse((o) => {
      const { attributes, index } = (o as THREE.Mesh).geometry;
      for (const { array } of Object.values(attributes)) expect(array.every(Number.isFinite)).toBe(true);
      tris += (index?.count ?? attributes.position.count) / 3;
    });
  expect(tris).toBeGreaterThan(30_000);
  expect(tris).toBeLessThan(120_000);
});
