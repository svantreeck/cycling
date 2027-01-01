import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { getRoute, routeAt, ROUTE_IDS, type Route } from '../game/routes';
import { ROSES, ROSES_VARY } from './garden';
import { onPath, planPaths } from './pathPlan';
import { Roadside } from './roadside';
import { BY_PATHS, FIND_R, planByPaths, planRoadside, RUN_L, THEMES, ZONES, type FindKind, type RunKind } from './roadsidePlan';
import { SPAN_M } from './coverings';
import { Terrain } from './terrain';
import type { TreeSpec } from './trees';
import { FIELD_WALL } from './walls';

const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const beside = (route: Route, d: number, l: number): [number, number] => {
  const p = routeAt(route, d);
  return [p.x - p.dz * l, p.z + p.dx * l];
};

describe('beside the road', () => {
  it('puts something only where there is room for it', () => {
    const open = (d: number, l: number) => !(d > 900 && d < 1400) && !(l > 0 && d > 3000 && d < 3600);
    const { runs, finds } = planRoadside('valley', 8000, open);
    expect(runs.length).toBeGreaterThan(10);
    expect(finds.length).toBeGreaterThan(10);
    for (const r of runs) for (let d = r.from; d <= r.to; d += 2) expect(open(d, r.side * RUN_L)).toBe(true);
    for (const f of finds) expect(open(f.d, f.l)).toBe(true);
  });

  it('has the runs that have to be there, with nothing by them, and all else as it would be', () => {
    const given = [{ kind: 'rails', side: 1, from: 2000, to: 2030, seed: 0 } as const];
    const [bare, all] = [[], given].map((g) => planRoadside('valley', 8000, () => true, () => null, g));
    expect(all.runs[0]).toEqual(given[0]);
    const near = (r: { side: number; from: number; to: number }) => r.side === 1 && r.to > 1980 && r.from < 2050;
    expect(all.runs.filter(near)).toHaveLength(1);
    expect(all.finds.filter((f) => f.l > 0 && f.d > 2000 && f.d < 2030)).toEqual([]);
    const elsewhere = (runs: typeof all.runs) => runs.filter((r) => r.side === -1 || r.from > 2300 || r.to < 1700);
    expect(elsewhere(all.runs)).toEqual(elsewhere(bare.runs));
  });

  it('hides nothing behind a wall', () => {
    const { runs, finds } = planRoadside('rolling', 15_000, () => true);
    for (const f of finds) expect(runs.some((r) => r.side === Math.sign(f.l) && f.d + FIND_R > r.from && f.d - FIND_R < r.to)).toBe(false);
  });

  it('goes with the height: pumpkins in the woods, tall signs in the snow, and behind the snowbanks', () => {
    const zone = (d: number) => (d > 6000 && d < 9000 ? 'snow' : d > 5000 && d < 10_000 ? 'bare' : null);
    const { runs, finds } = planRoadside('emberwood', 16_000, () => true, zone);
    const kinds = (z: ReturnType<typeof zone>) => finds.filter((f) => zone(f.d) === z);
    for (const z of ['bare', 'snow'] as const) {
      expect(kinds(z).length).toBeGreaterThan(5);
      for (const f of kinds(z)) expect(ZONES[z].finds).toContain(f.kind);
    }
    for (const f of kinds(null)) expect(THEMES.emberwood.finds).toContain(f.kind);
    for (const f of kinds('snow')) expect(Math.abs(f.l) - FIND_R).toBeGreaterThan(9.6);
    for (const r of runs) for (const d of [r.from, r.to]) expect(zone(d)).toBe(r.kind === 'snowFence' ? 'bare' : null);
  });

  it('has the rest of what is in the snow beside the paths dug through it, clear of the banks and of the paths', () => {
    const route = getRoute('emberwood');
    const dug = [[8000, 1], [8300, -1], [9000, 1]].map(([d, side]) => {
      const p = routeAt(route, d);
      const [dx, dz] = [-p.dz * side, p.dx * side];
      return { d, side, dx, dz, paving: 'flags' as const, x: p.x + dx * 30, z: p.z + dz * 30 };
    });
    const paths = planPaths(route, dug, () => 1);
    const finds = planByPaths(route, paths, (d, l, margin) => !onPath(paths, ...beside(route, d, l), margin));
    expect(finds).toHaveLength(6);
    for (const { d, l, kind } of finds) {
      expect(BY_PATHS.flat()).toContain(kind);
      expect(Math.abs(l) - FIND_R, kind).toBeGreaterThan(10.1);
      // near enough to a path to be seen over the low banks there
      expect(Math.min(...paths.map((p) => Math.abs(p.d - d))), kind).toBeLessThan(9);
      expect(onPath(paths, ...beside(route, d, l), 1.5), kind).toBe(false);
    }
    // the first of each comes before the path, as you ride up to it
    expect(paths.map((p) => finds.filter((f) => Math.abs(f.d - p.d) < 9).map((f) => f.d < p.d))).toEqual([[true, false], [true, false], [true, false]]);
    // where that side is taken they're all beyond it, and where there's no room there's nothing
    const beyond = planByPaths(route, paths, (d) => paths.some((p) => d > p.d && d < p.d + 20));
    expect(beyond).toHaveLength(6);
    expect(planByPaths(route, paths, () => false)).toEqual([]);
  });

  it('keeps anchors, nets and boats by the harbor', () => {
    const zone = (d: number) => (d < 2000 ? 'harbor' : d > 6000 && d < 9000 ? 'cliffs' : null);
    const { finds } = planRoadside('lake', 16_000, () => true, zone);
    const where = (...kinds: FindKind[]) => new Set(finds.filter((f) => kinds.includes(f.kind)).map((f) => zone(f.d)));
    expect(where('mooredSign', 'nets', 'beachedBoat')).toEqual(new Set(['harbor']));
  });

  it('has field walls that go up and down with the land, and their stones and flat tops with them', () => {
    const route = getRoute('rolling');
    const terrain = new Terrain(route);
    // the steepest there is
    const steep = (d: number) => Math.abs(routeAt(route, d + 40).y - routeAt(route, d).y);
    const from = Array.from({ length: Math.floor(route.lengthM / 50) - 3 }, (_, i) => 50 + i * 50).reduce((a, b) => (steep(b) > steep(a) ? b : a));
    expect(steep(from)).toBeGreaterThan(1.2);
    const along = new Roadside({ route, terrain, plan: { runs: [{ kind: 'drystone', side: 1, from, to: from + 40, seed: 1 }], finds: [] }, dusk: false, low: false });
    for (const _ of along.build());
    const [cap, stones] = [along.group.children[0] as THREE.Mesh, along.group.children[0].children[0] as THREE.Mesh];
    // each of its lengths of 4 m has three faces, whose corners are at its beginning and its end by turns; the pillars come after them
    const at = cap.geometry.getAttribute('position');
    for (let i = 0; i < 10 * 3 * 4; i++) {
      const up = at.getY(i) - terrain.vergeAt(from + (Math.floor(i / 12) + (i % 2)) * 4, RUN_L);
      expect(up > 0.95 && up < 1.2, `${up}`).toBe(true);
    }
    const rows = Array.from(stones.geometry.getAttribute('uv').array).filter((_, i) => i % 2);
    const { deep, h, capH } = FIELD_WALL;
    expect(new Set(rows.map((v) => Math.round(v * SPAN_M * 100) / 100))).toEqual(new Set([-deep, h, h + capH]));
  });

  it('has roses that come and go slowly along a hedge, and never the same length of it twice in a row', () => {
    const route = getRoute('valley');
    const along = new Roadside({ route, terrain: new Terrain(route), plan: { runs: [{ kind: 'hedge', side: 1, from: 300, to: 800, seed: 1 }], finds: [] }, dusk: false, low: false });
    for (const _ of along.build());
    const looks = (along.group.userData.plants as TreeSpec[]).map(({ look, rot }, i) => ({ few: look === undefined ? ROSES.length : Math.floor(look / ROSES_VARY), look, rot, i }));
    expect(new Set(looks.map(({ few }) => few)).size).toBe(ROSES.length + 1);
    for (const { few, look, rot, i } of looks.slice(1)) {
      const last = looks[i - 1];
      expect(Math.abs(few - last.few)).toBeLessThan(3);
      if (look !== undefined && look === last.look) expect(Math.abs(Math.cos(rot - last.rot) + 1)).toBeLessThan(0.1);
    }
  });

  it('asks how high the ground is at each spot of a wall or a fence once, however many of its parts are there', () => {
    const route = getRoute('lake');
    const terrain = new Terrain(route);
    const asked = vi.spyOn(terrain, 'vergeAt');
    const kinds: RunKind[] = ['parapet', 'rails', 'splitRail', 'drystone', 'snowFence'];
    for (const kind of kinds) {
      asked.mockClear();
      for (const _ of new Roadside({ route, terrain, plan: { runs: [{ kind, side: 1, from: 300, to: 340, seed: 1 }], finds: [] }, dusk: false, low: false }).build());
      const spots = asked.mock.calls.map(([d, l]) => `${d} ${l}`);
      expect(spots.length, kind).toBeGreaterThan(8);
      expect(spots.length - new Set(spots).size, `${kind}: spots asked about again`).toBe(0);
    }
  });

  it.each(ROUTE_IDS)('builds all there is on %s, with sound shapes that keep off the road', (id) => {
    const route = getRoute(id);
    const terrain = new Terrain(route);
    const themes = [THEMES[id], ...(id === 'emberwood' ? [ZONES.bare, ZONES.snow] : id === 'lake' ? [ZONES.harbor, ZONES.cliffs] : [])];
    const [runs, finds] = [themes.flatMap((t) => t.runs), [...themes.flatMap((t) => t.finds), ...(id === 'emberwood' ? BY_PATHS.flat() : [])].filter((kind) => kind !== null)];
    const plan = {
      runs: [...new Set(runs)].map((kind: RunKind, i) => ({ kind, side: i % 2 ? (1 as const) : (-1 as const), from: 300 + i * 100, to: 340 + i * 100, seed: i })),
      finds: [...new Set(finds)].map((kind: FindKind, i) => ({ kind, d: 700 + i * 20, l: i % 2 ? 8.2 : -8.2, seed: i })),
    };
    const along = new Roadside({ route, terrain, plan, dusk: true, low: false });
    for (const _ of along.build());
    let near = Infinity;
    const p = new THREE.Vector3();
    along.group.traverse((o) => {
      const { geometry, instanceMatrix, count } = o as THREE.InstancedMesh;
      if (instanceMatrix) for (let i = 0; i < count; i++) near = Math.min(near, terrain.nearest(instanceMatrix.getComponent(i, 12), instanceMatrix.getComponent(i, 14)).dist);
      const at = instanceMatrix ? undefined : geometry?.getAttribute('position');
      // every corner would take a while
      for (let i = 0; at && i < at.count; i += 7) near = Math.min(near, terrain.nearest(p.fromBufferAttribute(at, i).x, p.z).dist);
    });
    // clear of the riders, and of the edge of the road
    expect(near).toBeGreaterThan(4.6);
  });
});
