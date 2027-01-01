import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { getRoute, routeAt } from '../game/routes';
import { buildCropland } from './cropland';
import type { Levels } from './farParts';
import { buildLand, type Cover } from './ground';
import type { Plot } from './patchwork';
import { Stage, type StageBase } from './stage';
import { finish } from './steps';
import { gridHeightAt, Terrain, terrainGrid, type TerrainGrid } from './terrain';
import { GRID_HIGH_M } from './world';

const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const route = getRoute('rolling');
const terrain = new Terrain(route);
const grid = terrainGrid(terrain, GRID_HIGH_M);
const bare = () => new THREE.MeshLambertMaterial();
const land = finish(buildLand({ terrain, grid, cover: { on: bare, plain: bare, banks: bare } as unknown as Cover, shaded: false, show: () => {} }));

const PLOTS: Plot[] = [
  { crop: 'maize', side: 1, from: 1200, to: 1340, near: 14.5, far: 74.5, along: false, seed: 1 },
  { crop: 'hay', side: -1, from: 1210, to: 1390, near: 14.5, far: 84.5, along: false, seed: 2 },
  { crop: 'plowed', side: 1, from: 1210, to: 1370, near: 90, far: 150, along: true, seed: 3 },
  // strips
  { crop: 'beans', side: -1, from: 1200, to: 1360, near: 100, far: 126, along: true, seed: 4 },
  { crop: 'maize', side: -1, from: 1200, to: 1360, near: 126, far: 152, along: true, seed: 5 },
];

const built = (plots: Plot[], from = (p: Plot) => p.near) => {
  const stage = new Stage<StageBase>({ route, terrain, clock: { value: 0 }, dusk: false, low: false, ground: (x, z) => gridHeightAt(grid, x, z) });
  finish(buildCropland(stage, { plots, grid, land, from }));
  const crops = stage.group.children.filter((o) => o.userData.levels) as THREE.Mesh[];
  return { crops, bales: stage.group.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh[] };
};
/** the ground in squares n times as wide */
const rough = (n: number): TerrainGrid => {
  const [cols, rows] = [Math.ceil(grid.cols / n), Math.ceil(grid.rows / n)];
  return { ...grid, step: grid.step * n, cols, rows, heights: Float32Array.from({ length: cols * rows }, (_, k) => grid.heights[Math.floor(k / cols) * n * grid.cols + (k % cols) * n]), fine: new Map() };
};
/** the triangles of one level, but the last ones' first corners say what they are: on top, or at the side */
function* triangles(mesh: THREE.Mesh, level: number) {
  const g = mesh.geometry;
  const [at, rows, of] = [g.getAttribute('position'), g.getAttribute('more'), g.index!];
  const { start, count } = (mesh.userData.levels as Levels)[level];
  for (let i = start; i < start + count; i += 3) {
    const three = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, of.getX(i + k)));
    const way = three[1].clone().sub(three[0]).cross(three[2].clone().sub(three[0]));
    yield { three, area: way.length() / 2, way: way.normalize(), side: rows.getY(of.getX(i)) >= 2 };
  }
}
/** how far along the road and from it a spot in this stretch is */
const spot = (x: number, z: number) => {
  let best = { off: Infinity, d: 0, l: 0 };
  for (let d = 1150; d < 1450; d += 0.5) {
    const q = routeAt(route, d);
    const off = Math.hypot(x - q.x, z - q.z);
    if (off < best.off) best = { off, d, l: (x - q.x) * -q.dz + (z - q.z) * q.dx };
  }
  return best;
};

describe('what grows on the plots', () => {
  it('is drawn as coarsely as the land under it, wherever that is seen from', () => {
    const pieces = new Set<unknown>();
    for (const m of built(PLOTS).crops) {
      const { center, radius } = m.geometry.boundingSphere!;
      const [i, j] = [center.x - grid.minX, center.z - grid.minZ].map((v) => Math.floor(v / grid.step));
      const piece = land.at(i, j)!;
      pieces.add(piece);
      expect([center.distanceTo(piece.ball.center), radius]).toEqual([0, piece.ball.radius]);
      expect((m.userData.levels as Levels).map(({ error, from }) => ({ error, from }))).toEqual(piece.levels.map(({ error, from }) => ({ error, from })));
    }
    expect(pieces.size).toBeGreaterThan(0);
    expect(pieces.size).toBe(built(PLOTS).crops.length);
  });

  it('leaves nothing standing behind rows of single plants that go all the way back', () => {
    const [maize] = PLOTS;
    expect(built([maize], () => maize.far - 1.6).crops).toHaveLength(0);
    expect(built([maize], () => maize.far - 20).crops.length).toBeGreaterThan(0);
  });

  it('covers its plots, and lets nothing of the ground through at any distance', () => {
    const { crops } = built(PLOTS);
    for (const n of [1, 2, 4]) {
      const under = rough(n);
      const height = (x: number, z: number) => (n === 1 ? gridHeightAt(grid, x, z) : gridHeightAt(under, x, z));
      let area = 0;
      for (const m of crops) {
        const level = (m.userData.levels as Levels).findIndex((l) => l.from === (n > 1 ? n * grid.step * 40 : 0));
        for (const { three, way, area: own, side } of triangles(m, level)) {
          if (side || own < 1e-4) continue;
          expect(way.y).toBeGreaterThan(0);
          area += own * way.y;
          // but at the edge of what's low, which goes into the ground
          for (const p of [three[0].clone().lerp(three[1], 0.5), three[1].clone().lerp(three[2], 0.4), three[0].clone().add(three[1]).add(three[2]).divideScalar(3)]) expect(p.y - height(p.x, p.z)).toBeGreaterThan(-0.12);
        }
      }
      const all = PLOTS.reduce((sum, p) => {
        // longer or shorter further out, where the road bends
        const long = Array.from({ length: 40 }, (_, k) => p.from + ((k + 0.5) * (p.to - p.from)) / 40).reduce((s, d) => {
          const [a, b] = [routeAt(route, d - 0.5), routeAt(route, d + 0.5)];
          return s + (1 - ((p.near + p.far) / 2) * p.side * Math.sin(Math.atan2(b.dz, b.dx) - Math.atan2(a.dz, a.dx))) * ((p.to - p.from) / 40);
        }, 0);
        return sum + long * (p.far - p.near);
      }, 0);
      expect(area / all, `${n} times as wide`).toBeGreaterThan(0.98);
      expect(area / all, `${n} times as wide`).toBeLessThan(1.02);
    }
  });

  it('has sides where it is tall that face out, but for those behind something taller', () => {
    const sides = (plots: Plot[]) => {
      const lengths = { near: 0, far: 0, ends: 0 };
      for (const m of built(plots).crops)
        for (const { three, way, area, side } of triangles(m, (m.userData.levels as Levels).length - 1)) {
          if (!side || area < 1e-3) continue;
          const mid = three[0].clone().add(three[1]).add(three[2]).divideScalar(3);
          const { d, l } = spot(mid.x, mid.z);
          // where two strips meet it's the front of the one behind
          const p = plots.find((p) => Math.abs(l * p.side - p.near) < 0.5) ?? plots.find((p) => l * p.side > p.near - 1 && l * p.side < p.far + 1)!;
          expect(p, `${d}, ${l}`).toBeTruthy();
          const q = routeAt(route, d);
          const [along, off] = [way.x * q.dx + way.z * q.dz, (way.x * -q.dz + way.z * q.dx) * p.side];
          if (Math.abs(along) > Math.abs(off)) {
            expect(Math.sign(along)).toBe(d > (p.from + p.to) / 2 ? 1 : -1);
            lengths.ends += area;
          } else {
            const out = Math.abs(l) > (p.near + p.far) / 2;
            expect(Math.sign(off), `${d}, ${l}`).toBe(out ? 1 : -1);
            lengths[out ? 'far' : 'near'] += area;
          }
        }
      return lengths;
    };
    const [corn, hay, plowed, beans, behind] = PLOTS;
    const alone = sides([corn]);
    for (const area of Object.values(alone)) expect(area).toBeGreaterThan(100);
    expect(sides([hay, plowed])).toEqual({ near: 0, far: 0, ends: 0 });
    // the beans hide nothing of the corn behind them, and it hides the back of them
    const both = sides([beans, behind]);
    expect(both.far).toBe(0);
    expect(both.near).toBeGreaterThan(sides([beans]).near + 100);
  });

  it('begins behind the rows of single plants, where there are any', () => {
    const [m] = built([PLOTS[0]], () => 40).crops;
    for (const { three } of triangles(m, (m.userData.levels as Levels).length - 1)) for (const p of three) expect(Math.abs(spot(p.x, p.z).l)).toBeGreaterThan(39.5);
  });

  it('leaves bales on the hay, all of them on it', () => {
    const { bales } = built(PLOTS);
    expect(bales).toHaveLength(1);
    expect(bales[0].count).toBeGreaterThan(5);
    const [m, p] = [new THREE.Matrix4(), new THREE.Vector3()];
    for (let i = 0; i < bales[0].count; i++) {
      bales[0].getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const { d, l } = spot(p.x, p.z);
      expect(l).toBeGreaterThan(-83);
      expect(l).toBeLessThan(-16);
      expect(d).toBeGreaterThan(1211);
      expect(d).toBeLessThan(1389);
      expect(Math.abs(p.y - gridHeightAt(grid, p.x, p.z))).toBeLessThan(0.3);
    }
    expect(built([PLOTS[0]]).bales).toHaveLength(0);
  });
});
