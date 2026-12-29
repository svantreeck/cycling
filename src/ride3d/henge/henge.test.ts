import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import type { Person } from '../folk';
import { Kit } from '../kit';
import { makeRoom, offFrom, planLandmarks } from '../landmarkPlan';
import { gridHeightAt, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { alongRoad, WorldTerrain } from '../worldTerrain';
import { AVENUE, BARROWS, DOLMEN, GROUNDS, OPENS, RING } from './land';
import { BOARD, FLOCK, peopleAt, WALK } from './people';
import { avenue, circle, tombs, type Put, type Standing } from './stones';

// coverings are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const { route } = worldRoads().roads.valley;
const terrain = alongRoad(new WorldTerrain(), 'valley');
const henge = terrain.henge!;
const plan = planLandmarks(route, terrain);
makeRoom(terrain, plan);
const own = plan.find((p) => p.kind === 'henge')!;
const grid = terrainGrid(terrain, GRID_HIGH_M);
const ground = (x: number, z: number) => gridHeightAt(grid, x, z);

const [k, dark] = [new Kit(), new Kit()];
const put: Put = (a, l, way, draw) => {
  const { x, z } = henge.at(a, l);
  for (const kit of [k, dark]) kit.push(x, ground(x, z), z, henge.turn(way));
  draw();
  for (const kit of [k, dark]) kit.pop();
};
const pairs = avenue(henge, AVENUE);
const stones: Standing[] = [...circle(k, henge, put), ...tombs(k, dark, put), ...pairs.map(({ a, l }) => ({ a, l, r: 0.5 }))];
const people = peopleAt(henge, ground);
/** where someone is on their way, in its own frame */
const walk = (p: Person) => {
  if (p.round) return Array.from({ length: 24 }, (_, i) => henge.on(p.round!.x + Math.sin((i / 12) * Math.PI) * p.round!.r, p.round!.z + Math.cos((i / 12) * Math.PI) * p.round!.r));
  const n = p.to ? 30 : 0;
  return Array.from({ length: n + 1 }, (_, i) => henge.on(p.x + ((p.to?.x ?? p.x) - p.x) * (i / (n || 1)), p.z + ((p.to?.z ?? p.z) - p.z) * (i / (n || 1))));
};

it('is the only one, clear of all else, before a bend where you ride straight at it', () => {
  expect(plan.filter((p) => p.kind === 'henge')).toHaveLength(1);
  for (const p of plan) if (p !== own) expect(offFrom(own, p.x, p.z), p.kind).toBeGreaterThan(p.r);
  const ring = henge.at(RING.a, RING.l);
  // within a narrow angle of where you're going, for a good while
  for (let d = henge.d - 160; d < henge.d - 45; d += 15) {
    const p = routeAt(route, d);
    const [x, z] = [ring.x - p.x, ring.z - p.z];
    expect((x * p.dx + z * p.dz) / Math.hypot(x, z), `${d.toFixed()} m`).toBeGreaterThan(Math.cos(0.62));
  }
});

it.each([GRID_HIGH_M, GRID_LOW_M])('stands on level ground, with round mounds behind it (a %i m mesh)', (step) => {
  const drawn = terrainGrid(terrain, step);
  const at = (a: number, l: number) => {
    const { x, z } = henge.at(a, l);
    return gridHeightAt(drawn, x, z);
  };
  for (let turn = 0; turn < 6.28; turn += 0.4) for (const r of [0, 5, 10, RING.r]) expect(Math.abs(at(RING.a + Math.cos(turn) * r, RING.l + Math.sin(turn) * r) - henge.levelAt()), `${turn} ${r}`).toBeLessThan(0.15);
  for (const { a, l, r, up } of BARROWS) {
    const round = Array.from({ length: 12 }, (_, i) => at(a + Math.cos(i * 0.52) * (r + 1), l + Math.sin(i * 0.52) * (r + 1)));
    expect(at(a, l) - round.reduce((sum, y) => sum + y, 0) / round.length, `${a}`).toBeGreaterThan(up * 0.65);
  }
});

it('has everyone on the ground, out of the stones and off the road', () => {
  expect(people.length).toBeGreaterThan(20);
  for (const p of people) {
    expect(Math.abs(p.y - ground(p.x, p.z)), p.wears ?? '').toBeLessThan(0.1);
    for (const { a, l } of walk(p)) {
      const where = `${p.wears ?? ''} ${a.toFixed(1)} ${l.toFixed(1)}`;
      expect(a > GROUNDS.from && a < GROUNDS.to && l > 6 && l < GROUNDS.far, where).toBe(true);
      for (const s of stones) expect(Math.hypot(s.a - a, s.l - l), where).toBeGreaterThan(s.r + 0.25);
    }
  }
  // those who walk round the altar aren't on each other's heels
  expect((2 * Math.PI * WALK.r) / WALK.n).toBeGreaterThan(2);
});

it('keeps the sheep off the avenue, the stones and the road', () => {
  for (const [a, l] of FLOCK) {
    const where = `${a} ${l}`;
    expect(a > GROUNDS.from && a < GROUNDS.to && l > GROUNDS.near && l < GROUNDS.far, where).toBe(true);
    for (const s of stones) expect(Math.hypot(s.a - a, s.l - l), where).toBeGreaterThan(s.r + 0.7);
    const [out, off] = [(a - RING.a) * OPENS.a + (l - RING.l) * OPENS.l, (a - RING.a) * OPENS.l - (l - RING.l) * OPENS.a];
    expect(out > 0 && Math.abs(off) < AVENUE.half + 0.5, where).toBe(false);
  }
});

it('leaves the way in free, between the stones', () => {
  for (let far = 14; far < AVENUE.to + 8; far += 0.5) {
    const { a, l } = henge.out(far);
    for (const s of stones) expect(Math.hypot(s.a - a, s.l - l), `${far}`).toBeGreaterThan(s.r + 1.4);
  }
  for (const o of [BOARD, DOLMEN]) expect(o.l).toBeGreaterThan(8);
});

it('is built of sound shapes, and not too many', () => {
  expect(stones.length).toBeGreaterThan(40);
  let tris = 0;
  for (const kit of [k, dark]) {
    expect(kit.frame.equals(new THREE.Matrix4())).toBe(true);
    kit.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.traverse((o) => {
      const { attributes, index } = (o as THREE.Mesh).geometry;
      for (const { array } of Object.values(attributes)) expect(array.every(Number.isFinite)).toBe(true);
      tris += (index?.count ?? attributes.position.count) / 3;
    });
  }
  expect(tris).toBeGreaterThan(5000);
  expect(tris).toBeLessThan(45_000);
});
