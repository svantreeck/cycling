import * as THREE from 'three/webgpu';
import { getRoute, routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { riverFor, type River } from './river';
import { piersOf, RoadBridges, type Crossing } from './roadBridges';
import { Terrain } from './terrain';
import { WorldTerrain } from './worldTerrain';

// the stone is painted on a canvas
const pen: object = new Proxy({}, { get: () => () => pen, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const world = new WorldTerrain();
const jade = world.jade!;
const valley = getRoute('valley');
const valleyLand = new Terrain(valley);
const { roads } = worldRoads();

interface Case {
  name: string;
  road: Route;
  land: Terrain;
  bridge: Crossing;
  /** which way the water goes at a spot */
  flowAt: (x: number, z: number) => { dx: number; dz: number };
}
const overRiver = (what: string, river: River, land: Terrain, own: Route): Case[] =>
  river.crossings.map((c, i) => ({
    name: `${what} at ${c.d} m`,
    road: c.on ?? own,
    land,
    bridge: { span: land.overRiver[i], over: c.d, kind: c.kind, archM: c.archM, flow: c.flow, waterY: river.at(c.s).y },
    flowAt: (x, z) => river.at(river.nearest(x, z)!.s),
  }));
const cases: Case[] = [
  ...overRiver('the world’s', world.river!, world, roads.valley.route),
  ...overRiver('the valley’s own', riverFor(valley)!, valleyLand, valley),
  {
    name: 'Jadewater’s',
    road: roads.jade.route,
    land: world,
    bridge: { span: world.spans.find((o) => o.on === roads.jade.route)!.span, over: jade.bridgeD, kind: 'red', flow: jade.bridgeFlow, waterY: jade.level },
    flowAt: () => jade.bridgeFlow,
  },
];
const build = ({ road, land, bridge }: Case) => {
  const mesh = new RoadBridges({ route: road, low: true, ground: (x, z) => land.heightAt(x, z) }).build(bridge);
  mesh.updateMatrixWorld(true);
  return mesh;
};

/** the angle between two ways to go, whichever way along each (degrees) */
const between = (ax: number, az: number, bx: number, bz: number) => (Math.asin(Math.min(1, Math.abs(ax * bz - az * bx) / (Math.hypot(ax, az) * Math.hypot(bx, bz)))) * 180) / Math.PI;
/** as good as along the current (degrees) */
const NEAR = 5;

describe.each(cases)('$name', (c) => {
  it('has the long sides of its piers along the current', () => {
    const mesh = build(c);
    const points: { x: number; z: number }[] = [];
    mesh.traverse((o) => {
      const at = (o as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) if (at.getY(i) < c.bridge.waterY) points.push({ x: at.getX(i), z: at.getZ(i) });
    });
    const rows = piersOf(c.road, c.bridge).map((row) => row.map(({ d, l }) => {
      const p = routeAt(c.road, d);
      return { x: p.x - p.dz * l, z: p.z + p.dx * l };
    }));
    let looked = 0;
    for (const row of rows) {
      const [a, m, b] = [row[0], row[(row.length - 1) / 2], row[row.length - 1]];
      const { dx, dz } = c.flowAt(m.x, m.z);
      expect(between(b.x - a.x, b.z - a.z, dx, dz)).toBeLessThan(NEAR);
      // and what's built there: everything of this pier that's in the water, from one end to the other
      const off = (p: { x: number; z: number }) => Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / Math.hypot(b.x - a.x, b.z - a.z);
      const mine = points.filter((p) => off(p) < 1.5);
      if (!mine.length) continue;
      looked++;
      const along = (p: { x: number; z: number }) => (p.x - m.x) * dx + (p.z - m.z) * dz;
      const ends = [Math.min(...mine.map(along)), Math.max(...mine.map(along))].map((end) => {
        const there = mine.filter((p) => Math.abs(along(p) - end) < 0.6);
        return { x: there.reduce((s, p) => s + p.x, 0) / there.length, z: there.reduce((s, p) => s + p.z, 0) / there.length };
      });
      expect(between(ends[1].x - ends[0].x, ends[1].z - ends[0].z, dx, dz)).toBeLessThan(NEAR);
      expect(Math.hypot(ends[1].x - ends[0].x, ends[1].z - ends[0].z)).toBeGreaterThan(6);
    }
    expect(looked).toBeGreaterThan(1);
  });

  it('carries both edges of the road wherever the ground falls away from it', () => {
    const mesh = build(c);
    const ray = new THREE.Raycaster();
    const [a, b] = c.bridge.span;
    for (let d = Math.ceil(a) - 12; d < b + 12; d++)
      for (const l of [-3.9, 3.9]) {
        const p = routeAt(c.road, d);
        const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
        if (p.y - c.land.heightAt(x, z) < 1.75) continue;
        ray.set(new THREE.Vector3(x, p.y + 3, z), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(mesh, true)[0]?.distance ?? Infinity, `${l} m right at ${d} m`).toBeLessThan(4.2);
      }
  });
});

it('has the ones over the falls and the gorge straight across, as the water is', () => {
  const at = (p: { x: number; z: number }, q: { x: number; z: number }, road: Route, d: number) => {
    const { dx, dz } = routeAt(road, d);
    return between(q.x - p.x, q.z - p.z, -dz, dx);
  };
  const { lake, ember } = world;
  const gorge = [-12, 12].map((up) => ember!.fromGorge(ember!.streamBend(up), up));
  expect(at(gorge[0], gorge[1], roads.mountain.route, ember!.gorgeD)).toBeLessThan(NEAR);
  expect(Math.abs(lake!.riverBend(12) - lake!.riverBend(0)) / 12).toBeLessThan(Math.tan((NEAR * Math.PI) / 180));
});
