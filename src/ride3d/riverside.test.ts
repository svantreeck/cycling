import { getRoute } from '../game/routes';
import { RIVER_BRIDGE_D } from '../game/world/roads';
import { tripRoute } from '../game/world/trip';
import { planLandmarks } from './landmarkPlan';
import { riverFor, type River } from './river';
import * as THREE from 'three/webgpu';
import { RIFFLES_S } from './riverScene';
import { onRiverside, planRiverside, RiversideScene, type Riverside } from './riverside';
import { RoadBridges } from './roadBridges';
import { across } from './sidePath';
import { Terrain } from './terrain';
import { WorldTerrain } from './worldTerrain';

const pen: object = new Proxy({}, { get: () => () => pen, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const route = getRoute('valley');
const river = riverFor(route)!;
const terrain = new Terrain(route);
const plan = planRiverside(river);
const world = new WorldTerrain();

/** a boat's corners: how far along the river from its middle, how far from the river's middle on its own side, and how high over the water */
function boatPoints(on: River, land: Terrain, boat: Riverside) {
  const { group } = new RiversideScene({ river: on, dusk: false, low: true, ground: (x, z) => land.heightAt(x, z) }, [plan[0], boat]);
  const built = group.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh);
  // the mill comes first, for its wheel
  const at = built[built.length - 1].geometry.getAttribute('position');
  const p = on.at(boat.s);
  return Array.from({ length: at.count }, (_, i) => {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const [ex, ez] = [x - p.x, z - p.z];
    return { x, z, along: ex * p.dx + ez * p.dz, out: (ez * p.dx - ex * p.dz) * boat.side, up: y - p.y };
  });
}
/** it's all hull and cabin this far from its middle, but for its rounded ends: that's where the ropes and posts begin (m) */
const HULL_M = 14.1;
/** under a bridge there's to be this much over them, and that even as far off their line (m) */
const AIR_M = 1;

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

it('has its boats afloat, clear of the bank, and within the room they were given', () => {
  for (const [on, land] of [[river, terrain], [world.river!, world]] as const)
    for (const boat of planRiverside(on).filter((p) => p.kind === 'boat')) {
      const points = boatPoints(on, land, boat);
      expect(Math.max(...points.map((p) => Math.abs(p.along))), `at ${boat.s}`).toBeLessThan(boat.half);
      const hull = points.filter((p) => Math.abs(p.along) < HULL_M && p.up > -0.1);
      expect(hull.length).toBeGreaterThan(100);
      for (const p of hull) {
        expect(on.water(p.x, p.z)!.edge, `at ${boat.s}`).toBeLessThan(-0.2);
        // and more than half of the river is left for others
        expect(p.out, `at ${boat.s}`).toBeGreaterThan(2);
      }
    }
});

it('has boats that could pass under the bridge on the lake’s road, with air all round', () => {
  const on = world.river!;
  const [cross, span] = [on.crossings[3], world.overRiver[3]];
  expect(cross.d).toBe(RIVER_BRIDGE_D);
  const water = on.at(cross.s).y;
  const bridge = new RoadBridges({ route: cross.on!, low: true, ground: (x, z) => world.heightAt(x, z) }).build({ span, over: cross.d, kind: cross.kind, archM: cross.archM, flow: cross.flow, waterY: water });
  bridge.updateMatrixWorld(true);
  // how far to the side of its own middle everything on them is, and how high
  const boats = planRiverside(on).filter((p) => p.kind === 'boat').flatMap((boat) => {
    const points = boatPoints(on, world, boat).filter((p) => Math.abs(p.along) < HULL_M);
    const outs = points.map((p) => p.out);
    const middle = (Math.min(...outs) + Math.max(...outs)) / 2;
    return points.map((p) => ({ off: Math.abs(p.out - middle), up: p.up }));
  });
  const half = Math.max(...boats.map((p) => p.off));
  expect(Math.max(...boats.map((p) => p.up))).toBeGreaterThan(5);
  // straight up from the water, all the way through under the road: with air over whatever is there of a boat, even one a little off its line
  const ray = new THREE.Raycaster();
  for (let l = -half - AIR_M; l <= half + AIR_M; l += 0.2) {
    const high = Math.max(...boats.filter((p) => p.off >= Math.abs(l) - AIR_M - 1e-6).map((p) => p.up));
    for (let s = -5; s <= 5; s += 1) {
      const p = on.at(cross.s + s);
      ray.set(new THREE.Vector3(p.x - p.dz * l, water, p.z + p.dx * l), new THREE.Vector3(0, 1, 0));
      expect(ray.intersectObject(bridge, true)[0]?.distance ?? Infinity, `${l.toFixed(1)} m from the middle`).toBeGreaterThan(high + AIR_M);
    }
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
