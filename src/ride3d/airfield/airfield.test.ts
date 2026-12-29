import { worldRoads } from '../../game/world/roads';
import { crosswalksOf } from '../crosswalks';
import { offFrom, planLandmarks } from '../landmarkPlan';
import { doorOf } from '../landmarks';
import { nearestAlong } from '../pathPlan';
import { gridHeightAt, terrainGrid } from '../terrain';
import { alongRoad, WorldTerrain } from '../worldTerrain';
import { Circuit, HIGH_M, itsTime, lowSpots, ROLL_M, WAITS_A, type Fix } from './circuit';
import type { Area } from '../lot';
import { APRON, FIELD, HANGAR, RUNWAY, STANDS, TERMINAL } from './land';
import { peopleAt } from './people';
import { roundedBox, spotsOn, wall } from '../rounded';
import { strokesOf } from './strokes';
import { TOWER, WING } from './terminal';
import { FENCE, SOCK } from './yard';
import * as THREE from 'three/webgpu';

const world = new WorldTerrain();
const { route } = worldRoads().roads.hills;
const terrain = alongRoad(world, 'hills');
const field = terrain.airfield!;
const plan = planLandmarks(route, terrain);
const place = plan.find((p) => p.kind === 'airfield')!;
const circuit = new Circuit(field);
const at = (t: number) => circuit.at(t, {} as Fix);
const within = ({ a, l }: { a: number; l: number }, o: Area, by = 0) => a > o.from - by && a < o.to + by && l > o.near - by && l < o.far + by;
/** the ground the hangar and the terminal stand on */
const HANGAR_AT: Area = { from: HANGAR.a, to: HANGAR.a + HANGAR.d, near: HANGAR.l - HANGAR.w / 2, far: HANGAR.l + HANGAR.w / 2 };
const TERMINAL_AT: Area = { from: -WING.to, to: WING.to, near: TERMINAL.l - 1, far: TERMINAL.l + 10 };

it('lies across the road from the station halfway, clear of all else there', () => {
  const station = terrain.rail!.stations.find((s) => !s.end)!;
  expect(field.d).toBeCloseTo(terrain.rail!.dAt(station.way), 1);
  for (const p of plan) if (p !== place) expect(offFrom(place, p.x, p.z), p.kind).toBeGreaterThan(Math.min(p.r, 60));
  for (const o of [HANGAR_AT, TERMINAL_AT, RUNWAY, APRON]) expect(within({ a: o.from, l: o.near }, FIELD) && within({ a: o.to, l: o.far }, FIELD)).toBe(true);
});

it('has a crosswalk that leads straight to its door', () => {
  const door = doorOf(place)!;
  const { d, l } = nearestAlong(route, door.x, door.z, field.d);
  expect(crosswalksOf(route).map((c) => c.d - d)).toEqual([expect.closeTo(0, 1)]);
  expect(l).toBeGreaterThan(TERMINAL.l - 3);
});

it('lies level along the road, and rises away from it, as far as you see', () => {
  const grid = terrainGrid(terrain, 24);
  for (let l = FIELD.near + 14; l < FIELD.far - 4; l += 12)
    for (let a = FIELD.from + 4; a < FIELD.to; a += 17) {
      const { x, z } = field.at(a, l);
      expect(gridHeightAt(grid, x, z), `${a} ${l}`).toBeCloseTo(field.levelAt(l), 0);
    }
});

describe('the yellow plane', () => {
  const fixes = Array.from({ length: Math.floor(circuit.seconds * 4) }, (_, i) => ({ t: i / 4, ...at(i / 4) }));

  it('takes off from the runway, and lands on it', () => {
    expect(at(0)).toMatchObject({ a: WAITS_A, up: 0, v: 0 });
    for (const f of fixes) if (f.up <= 0.3 && f.t < 80) expect(within(f, RUNWAY), `${f.t}`).toBe(true);
    expect(Math.max(...fixes.map((f) => f.up))).toBeGreaterThan(HIGH_M - 6);
    const lifts = fixes.find((f) => f.up > 0.3)!;
    expect(lifts.a - WAITS_A).toBeGreaterThan(ROLL_M);
    // and has turned round once it's back, as it stood
    const last = fixes[fixes.length - 1];
    expect(Math.hypot(last.a - WAITS_A, last.l - 95)).toBeLessThan(3);
  });

  it('goes smoothly all the way', () => {
    fixes.slice(1).forEach((f, i) => {
      const e = fixes[i];
      expect(Math.hypot(f.a - e.a, f.l - e.l), `${f.t}`).toBeLessThan(Math.max(f.v, e.v) / 4 + 0.2);
      expect(Math.abs(f.nose - e.nose)).toBeLessThan(0.06);
      expect(Math.abs(f.lean - e.lean)).toBeLessThan(0.16);
      expect(Math.abs(f.way - e.way)).toBeLessThan(0.3);
    });
  });

  it('keeps off the land, the tower, and all that stands on the field', () => {
    for (const f of fixes) {
      const { x, z } = field.at(f.a, f.l);
      const over = field.levelAt(95) + f.up - terrain.heightAt(x, z);
      if (!within(f, FIELD)) expect(over, `${f.t}`).toBeGreaterThan(f.up > 25 ? 20 : 3);
      if (f.up < TOWER.tip + 10) expect(Math.hypot(f.a - TERMINAL.a, f.l - TERMINAL.l + TOWER.z)).toBeGreaterThan(40);
      if (f.up > 8) continue;
      // its wings, on the ground and just over it
      for (const o of [APRON, HANGAR_AT]) if (f.t < 80) expect(within(f, o, 6.7), `${f.t}`).toBe(false);
      for (const { a, l } of [SOCK, ...Object.values(STANDS)]) expect(Math.hypot(f.a - a, f.l - l), `${f.t}`).toBeGreaterThan(13);
    }
    expect(lowSpots(field).length).toBeGreaterThan(20);
  });

  it('comes over the road ahead of whoever sets it off', () => {
    for (const v of [4, 8, 12]) {
      const from = Array.from({ length: 600 }, (_, i) => i - 300).find((a) => itsTime(a, v))!;
      const over = fixes.find((f) => f.l < 0 && f.up > 10)!;
      const ahead = over.a - (from + over.t * v);
      expect(ahead, `${v}`).toBeGreaterThan(150);
      expect(ahead, `${v}`).toBeLessThan(330);
    }
    // and not once you've gone by, nor while you're far off
    expect(itsTime(100, 8) || itsTime(-400, 8)).toBe(false);
  });
});

it('has people who stand on something, and in nothing and nobody', () => {
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  const people = peopleAt({ route, terrain, field, ground, liner: new THREE.Matrix4().makeRotationY(2).setPosition(field.at(STANDS.airliner.a, STANDS.airliner.l).x, 0, field.at(STANDS.airliner.a, STANDS.airliner.l).z) });
  const still = people.filter((p) => !p.to).map((p) => ({ ...p, ...field.on(p.x, p.z), over: p.y - ground(p.x, p.z) }));
  expect(still.length).toBeGreaterThan(25);
  for (const p of still) {
    const roof = p.over > 2;
    expect(roof ? Math.abs(p.over - WING.roof) < 0.5 : p.over >= 0 && p.over < 0.2, `${p.a} ${p.l}`).toBe(true);
    expect(within(p, TERMINAL_AT, roof ? -0.3 : 0)).toBe(roof);
    expect(within(p, RUNWAY, 8)).toBe(false);
    // on their side of the fence
    if (p.a > FENCE.from && p.a < FENCE.to && !within(p, HANGAR_AT)) expect(Math.abs(p.l - FENCE.l)).toBeGreaterThan(0.4);
  }
  still.forEach((p, i) => still.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.a} ${p.l}`).toBeGreaterThan(0.7)));
  // those who go over the road wait for you
  for (const p of people) if (p.to) expect(p.yields!.to - p.yields!.from).toBeGreaterThan(9);
});

it('writes numbers of the same height side by side', () => {
  const all = strokesOf('N95').flat();
  expect(Math.min(...all.map(([v]) => v))).toBeCloseTo(-0.5);
  expect(Math.max(...all.map(([v]) => v))).toBeCloseTo(0.5);
  for (const [, from, to] of all) expect(to).toBeGreaterThan(from);
});

it('has walls that run round corners, and look outward all the way', () => {
  const box = roundedBox(-6, 6, -10, 0, [1.8, 0.5, 0.5, 1.8]);
  const g = wall(box, 0, 3);
  const [p, n, of] = [g.getAttribute('position'), g.getAttribute('normal'), g.index!];
  const [a, b, c, way, faces] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  for (let i = 0; i < of.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, of.getX(i + k)));
    faces.crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (faces.length() < 1e-9) continue;
    expect(faces.dot(way.fromBufferAttribute(n, of.getX(i)))).toBeGreaterThan(0);
    expect(faces.dot(a.clone().sub(new THREE.Vector3(0, a.y, -5)))).toBeGreaterThan(0);
  }
  const posts = spotsOn(box, 1.25);
  posts.slice(1).forEach((q, i) => expect(Math.hypot(q.x - posts[i].x, q.z - posts[i].z)).toBeLessThan(1.4));
});
