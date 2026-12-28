import { getRoute } from '../game/routes';
import { tripRoute } from '../game/world/trip';
import { planLandmarks } from './landmarkPlan';
import { riverFor } from './river';
import * as THREE from 'three/webgpu';
import { RIFFLES_S } from './riverScene';
import { onRiverside, planRiverside, RiversideScene } from './riverside';
import { across } from './sidePath';
import { Terrain } from './terrain';

const pen: object = new Proxy({}, { get: () => () => pen, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const route = getRoute('valley');
const river = riverFor(route)!;
const terrain = new Terrain(route);
const plan = planRiverside(river);

it('has a mill, boats and people fishing, each with room to itself', () => {
  expect(plan.filter((p) => p.kind === 'mill')).toHaveLength(1);
  expect(plan.filter((p) => p.kind === 'boat').length).toBeGreaterThan(8);
  expect(plan.filter((p) => p.kind === 'stage').length).toBeGreaterThan(4);
  for (const a of plan) for (const b of plan) if (a !== b) expect(Math.abs(a.s - b.s), `${a.kind} at ${a.s}, ${b.kind} at ${b.s}`).toBeGreaterThan(a.half + b.half);
});

it('is all on the bank across from the road, away from the bridges, the lakes and the landmarks', () => {
  const marks = planLandmarks(route, terrain);
  for (const p of plan) {
    const what = `${p.kind} at ${p.s}`;
    const [far, near] = [1, -1].map((g) => across(river, p.s, (p.side * g) as 1 | -1, river.half(p.s) + 3));
    expect(terrain.nearest(far.x, far.z).dist, what).toBeGreaterThan(terrain.nearest(near.x, near.z).dist);
    for (const e of [-1, 0, 1]) {
      const spot = across(river, p.s + e * p.half, p.side, river.half(p.s) + 1);
      expect(river.bridgeDist(spot.x, spot.z), what).toBeGreaterThan(30);
      expect(Math.min(...marks.map((m) => Math.hypot(m.x - spot.x, m.z - spot.z))), what).toBeGreaterThan(14);
    }
    expect(Math.min(p.s, river.lengthM - p.s), what).toBeGreaterThan(150);
  }
});

it('leaves the rapids clear, and they keep away from the bridges', () => {
  // on the way round the world as well, where the river takes other turns
  for (const r of [river, riverFor(tripRoute({ start: 'valley', switched: [] }))!])
    for (const s of RIFFLES_S) {
      for (const p of planRiverside(r)) expect(Math.abs(p.s - s) - p.half, `${p.kind} at ${p.s}, rapids at ${s}`).toBeGreaterThan(20);
      const { x, z } = r.at(s);
      expect(r.bridgeDist(x, z), `rapids at ${s}`).toBeGreaterThan(40);
    }
});

it('stands at the water, with firm ground behind it', () => {
  for (const p of plan) {
    const out = river.half(p.s);
    const [wet, dry] = [across(river, p.s, p.side, out - 2), across(river, p.s, p.side, out + 4)];
    expect(terrain.heightAt(wet.x, wet.z), `${p.kind} at ${p.s}`).toBeLessThan(wet.y);
    expect(terrain.heightAt(dry.x, dry.z), `${p.kind} at ${p.s}`).toBeGreaterThan(dry.y);
    expect(terrain.heightAt(dry.x, dry.z) - dry.y).toBeLessThan(2.5);
  }
});

it('keeps trees off, but only on its own bank', () => {
  const mill = plan[0];
  const [on, over, past] = [across(river, mill.s, mill.side, river.half(mill.s) + 4), across(river, mill.s, -mill.side as 1 | -1, river.half(mill.s) + 4), across(river, mill.s + 60, mill.side, 14)];
  expect(onRiverside(river, plan, on.x, on.z, 2)).toBe(true);
  expect(onRiverside(river, plan, over.x, over.z, 2)).toBe(false);
  expect(onRiverside(river, plan, past.x, past.z, 2)).toBe(false);
});

it('has the river push the wheel along, not the other way', () => {
  const scene = new RiversideScene({ river, dusk: false, low: true, ground: (x, z) => terrain.heightAt(x, z) }, plan);
  const { wheel } = scene as unknown as { wheel: THREE.Group };
  const paddle = (time: number) => {
    scene.update(time, 0, 0);
    scene.group.updateMatrixWorld(true);
    // the one that's lowest, in the water, when the wheel is as it was built
    return wheel.children[0].localToWorld(new THREE.Vector3(0, -2.9, 0));
  };
  const moved = paddle(0.2).sub(paddle(0));
  const [from, to] = [river.at(plan[0].s - 2), river.at(plan[0].s + 2)];
  expect(river.at(0).y).toBeGreaterThan(river.at(river.lengthM).y);
  expect(moved.x * (to.x - from.x) + moved.z * (to.z - from.z)).toBeGreaterThan(0.5);
});
