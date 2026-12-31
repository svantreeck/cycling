import * as THREE from 'three/webgpu';
import { Kit, rng } from '../kit';
import { planLandmarks, type Placed } from '../landmarkPlan';
import type { Local } from '../locals';
import { Pumpkins } from '../pumpkin';
import { worldRoads } from '../../game/world/roads';
import { alongRoad, WorldTerrain } from '../worldTerrain';
import { dogCamp, MUSHERS } from './dogs';
import { farmStand, STAND_FOLK } from './farmStand';
import { harvest, HARVEST_FOLK } from './harvest';
import { BARN_FOLK, roundBarn } from './roundBarn';
import { school, SCHOOL_FOLK } from './school';
import { ARMS, DOGS, EMBER, ember, HOLLOW, hollow } from './sheets';
import { VIEW_FOLK, viewpoint } from './viewpoint';
import { TOWER_FOLK, waterTower } from './waterTower';
import type { Yard } from './yard';

// coverings are painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const PLACES: [kind: Placed['kind'], draw: (o: Yard) => number | void, folk: Local[]][] = [
  ['watertower', waterTower, TOWER_FOLK],
  ['roundbarn', roundBarn, BARN_FOLK],
  ['farmstand', farmStand, STAND_FOLK],
  ['harvester', harvest, HARVEST_FOLK],
  ['schoolhouse', school, SCHOOL_FOLK],
  ['viewpoint', viewpoint, VIEW_FOLK],
  ['sleddogs', dogCamp, MUSHERS],
];
const world = new WorldTerrain();
const { roads } = worldRoads();
const placed = (['hills', 'mountain'] as const).flatMap((id) => planLandmarks(roads[id].route, alongRoad(world, id)));

/** Everything a place is built of, on level ground, as triangles. */
function built(draw: (o: Yard) => number | void) {
  const [k, g, art, rounds, crop] = [new Kit(), new Kit(), new Kit(), new Map<string, Kit>(), new Pumpkins()];
  const [turning, planted]: THREE.BufferGeometry[][] = [[], []];
  const floor = draw({
    k,
    dry: k,
    g,
    art,
    crop,
    rand: rng(7),
    glow: '#ffffff',
    dusk: true,
    ground: () => 0,
    base: () => 0,
    round: (of) => rounds.get(of) ?? rounds.set(of, new Kit()).get(of)!,
    turns: (one, x, y, z, ry) => one.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.traverse((o) => turning.push((o as THREE.Mesh).geometry.clone().rotateY(ry).translate(x, y, z))),
    plants: (one, at) => at.forEach((m) => planted.push(one.clone().applyMatrix4(m))),
  });
  const solid: THREE.BufferGeometry[] = [];
  for (const kit of [k, g, art, ...rounds.values()]) {
    // whatever moved into a frame of its own has moved back out
    expect(kit.frame.equals(new THREE.Matrix4())).toBe(true);
    kit.build(new THREE.MeshLambertMaterial({ vertexColors: true }))?.traverse((o) => solid.push((o as THREE.Mesh).geometry));
  }
  crop.build(new THREE.MeshLambertMaterial({ vertexColors: true }))?.traverse((o) => solid.push((o as THREE.Mesh).geometry));
  return { solid: solid.filter(Boolean).map(corners), turning: turning.filter(Boolean).map(corners), planted: planted.map(corners), floor: typeof floor === 'number' ? floor : 0 };
}
/** three corners to a triangle, nine numbers */
const corners = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array as Float32Array;

describe.each(PLACES)('the %s', (kind, draw, folk) => {
  const { solid, turning, planted, floor } = built(draw);
  const { r } = placed.find((p) => p.kind === kind)!;

  it('stands once in the world, on its own ground', () => {
    expect(placed.filter((p) => p.kind === kind)).toHaveLength(1);
    let far = 0;
    for (const at of [...solid, ...turning, ...planted])
      for (let i = 0; i < at.length; i += 3) {
        expect(Number.isFinite(at[i] + at[i + 1] + at[i + 2])).toBe(true);
        far = Math.max(far, Math.hypot(at[i], at[i + 2]));
      }
    expect(far).toBeLessThan(r + 0.5);
    for (const { x, z, to } of folk) for (const [a, b] of [[x, z], ...(to ? [to] : [])]) expect(Math.hypot(a, b)).toBeLessThan(r + 0.5);
  });

  it('is built of few enough triangles', () => {
    const n = (of: Float32Array[]) => of.reduce((sum, at) => sum + at.length / 9, 0);
    expect(n(solid) + n(turning)).toBeGreaterThan(1500);
    expect(n(solid) + n(turning)).toBeLessThan(17_000);
    expect(n(planted)).toBeLessThan(26_000);
  });

  it('has nobody standing in anything', () => {
    for (const p of folk) {
      if (p.sits) continue;
      const n = p.to ? 12 : 0;
      const [size, foot] = [1.35 * (p.size ?? 1), (p.up ?? 0) + (p.floor ? floor : 0)];
      for (let i = 0; i <= n; i++) {
        const [x, z] = [p.x + ((p.to?.[0] ?? p.x) - p.x) * (i / (n || 1)), p.z + ((p.to?.[1] ?? p.z) - p.z) * (i / (n || 1))];
        // round their middle, above what they stand on and below their chin
        const near = nearest(solid, x, z, foot + 0.3 * size, foot + 0.9 * size);
        expect(near, `${p.wears ?? 'one'} at ${x.toFixed(1)} ${z.toFixed(1)}`).toBeGreaterThan(0.3 * size);
      }
    }
  });
});

/** How near anything comes to an upright line, between two heights (m). */
function nearest(of: Float32Array[], x: number, z: number, from: number, to: number) {
  let least = Infinity;
  for (const at of of)
    for (let i = 0; i < at.length; i += 9) {
      if (Math.min(at[i + 1], at[i + 4], at[i + 7]) > to || Math.max(at[i + 1], at[i + 4], at[i + 7]) < from) continue;
      if (Math.min(at[i], at[i + 3], at[i + 6]) > x + 1 || Math.max(at[i], at[i + 3], at[i + 6]) < x - 1 || Math.min(at[i + 2], at[i + 5], at[i + 8]) > z + 1 || Math.max(at[i + 2], at[i + 5], at[i + 8]) < z - 1) continue;
      const steps = 12;
      for (let a = 0; a <= steps; a++)
        for (let b = 0; a + b <= steps; b++) {
          const [u, v] = [a / steps, b / steps];
          const w = 1 - u - v;
          const y = at[i + 1] * w + at[i + 4] * u + at[i + 7] * v;
          if (y > from && y < to) least = Math.min(least, Math.hypot(at[i] * w + at[i + 3] * u + at[i + 6] * v - x, at[i + 2] * w + at[i + 5] * u + at[i + 8] * v - z));
        }
    }
  return least;
}

it.each([['Hollowbrook', HOLLOW, hollow], ['Emberwood', EMBER, ember]] as const)('has a sheet for %s on which nothing lies over anything else', (_, sheet, onto) => {
  const spots = Object.entries(sheet.on);
  for (const [name, [x, y, w, h]] of spots) {
    expect(sheet.draw[name], name).toBeDefined();
    expect(x >= 0 && y >= 0 && x + w <= sheet.w && y + h <= sheet.h, name).toBe(true);
    for (const [other, [ox, oy, ow, oh]] of spots) if (other !== name) expect(x + w <= ox || ox + ow <= x || y + h <= oy || oy + oh <= y, `${name} and ${other}`).toBe(true);
    const uv = onto(name, new THREE.PlaneGeometry(1, 1)).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) expect(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1, name).toBe(true);
  }
  expect(Object.keys(sheet.draw)).toHaveLength(spots.length);
});

it('has a board for each arm of the signpost, and for each dog', () => {
  ARMS.forEach((_, i) => expect(EMBER.on[`arm${i}`]).toBeDefined());
  DOGS.forEach((_, i) => expect(EMBER.on[`dog${i}`]).toBeDefined());
});
