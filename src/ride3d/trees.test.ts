import * as THREE from 'three/webgpu';
import { ROUTE_IDS } from '../game/routes';
import type { Glance } from './hidden';
import { FAR_M, Forest, FULL_LOW_M, FULL_M, inGroves, NEAR_M, pickWood, Thicket, TREE_KINDS, WOODS, type TreeSpec } from './trees';

// a pen that takes any stroke
const pen: object = new Proxy({}, { get: () => () => {}, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

/** a tree every 5 m along x, of each kind in turn */
const row = (n: number): TreeSpec[] =>
  Array.from({ length: n }, (_, i) => ({ kind: TREE_KINDS[i % 4], x: i * 5, y: 0, z: 0, h: 10, girth: 1, rot: 0, color: new THREE.Color(i / n, 0, 0) }));

/** where each crown is drawn (its x), full (they cast shadows) and simple */
function drawn(f: Forest) {
  const out = { full: [] as number[], simple: [] as number[] };
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  f.group.children.forEach((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.instanceColor) return;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      mesh.getColorAt(i, c);
      const x = m.elements[12];
      // it kept its own color wherever it was moved to
      expect(c.r).toBeCloseTo(x / 5 / 400, 5);
      out[mesh.castShadow ? 'full' : 'simple'].push(x);
    }
  });
  out.full.sort((a, b) => a - b);
  out.simple.sort((a, b) => a - b);
  return out;
}

/** a camera 3 m up at (x, z), looking along `yaw`: 0 is down the row */
function camera(x: number, z = 0, yaw = 0) {
  const c = new THREE.PerspectiveCamera(60, 1.6, 0.5, 6000);
  c.position.set(x, 3, z);
  c.lookAt(x + Math.cos(yaw), 3, z + Math.sin(yaw));
  return c;
}
const all = (f: Forest) => [...drawn(f).full, ...drawn(f).simple].sort((a, b) => a - b);

it('draws every tree in view once, the near ones in full, wherever the camera goes and turns', () => {
  const f = new Forest(row(400), false);
  for (const x of [0, 30, 60, 1000, 1995, 400, -5000])
    for (const yaw of [0, Math.PI, 1.2, -1.2]) {
      const c = camera(x, 0, yaw);
      f.update(c, null);
      const shown = all(f);
      expect(new Set(shown).size).toBe(shown.length);
      const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (const { x: tx } of row(400)) if ([0, 5, 10].some((y) => view.containsPoint(new THREE.Vector3(tx, y, 0)))) expect(shown).toContain(tx);
      expect(drawn(f).full).toEqual(shown.filter((tx) => Math.abs(tx - x) < FULL_M));
    }
});

it('draws none of the trees behind the camera, but for those close by', () => {
  const f = new Forest(row(400), false);
  f.update(camera(1000), null);
  expect(all(f)[0]).toBeGreaterThan(900);
  // and finds them again on turning round, without the camera moving
  f.update(camera(1000, 0, Math.PI), null);
  expect(all(f)[0]).toBe(0);
  expect(all(f).at(-1)).toBeLessThan(1100);
});

it.each([
  ['bamboo', NEAR_M.bamboo, 0.4],
  ['broadleaf', NEAR_M.leafy, 0.5],
  ['birch', NEAR_M.leafy, 0.5],
] as const)('draws %s that is neither near nor far with far fewer triangles, but just as big', (kind, nearM, share) => {
  const f = new Forest(row(100).map((t) => ({ ...t, kind })), false);
  f.update(camera(0), null);
  const crowns = (f.group.children as THREE.InstancedMesh[]).filter((m) => m.castShadow && m.instanceColor);
  // each shape it comes in, both versions
  for (let i = 0; i < crowns.length; i += 2) {
    const both = crowns.slice(i, i + 2);
    const [near, between] = both.map((m) => {
      m.geometry.computeBoundingBox();
      const x = new THREE.Matrix4();
      return { tris: m.geometry.getAttribute('position').count / 3, size: m.geometry.boundingBox!.getSize(new THREE.Vector3()), at: Array.from({ length: m.count }, (_, k) => (m.getMatrixAt(k, x), x.elements[12])) };
    });
    expect(Math.max(...near.at)).toBeLessThan(nearM);
    expect(Math.min(...between.at)).toBeGreaterThanOrEqual(nearM);
    expect(Math.max(...between.at)).toBeLessThan(FULL_M);
    expect(between.tris).toBeLessThanOrEqual(near.tris * share);
    // up to there the near ones are folded into the same shape
    const [full, plain] = both.map((m) => m.geometry);
    const folded = full.getAttribute('folded');
    expect(folded.count).toBe(full.getAttribute('position').count);
    const box = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => new THREE.Box3().setFromBufferAttribute(a as THREE.BufferAttribute);
    const [a, b] = [box(folded), box(plain.getAttribute('position'))];
    for (const k of ['x', 'y', 'z'] as const) {
      expect(a.min[k]).toBeCloseTo(b.min[k], 5);
      expect(a.max[k]).toBeCloseTo(b.max[k], 5);
      expect(Math.abs(between.size[k] / near.size[k] - 1)).toBeLessThan(0.12);
    }
  }
});

it('leaves out trees behind a hill, but not those near enough to cast a shadow; once in sight they stay a while', () => {
  const f = new Forest(row(400), false);
  const look = (yes: boolean, version: number) => ({ glance: { hidesFar: () => yes } as unknown as Glance, version });
  const c = camera(0);
  const far = () => all(f).filter((x) => x > FULL_M + 60).length;
  f.update(c, null);
  const before = far();
  expect(before).toBeGreaterThan(300);
  f.update(c, null, Infinity, look(true, 1));
  expect(far()).toBe(0);
  expect(drawn(f).full.length).toBeGreaterThan(40);
  // shown at once, and not hidden again by every other look
  f.update(c, null, Infinity, look(false, 2));
  expect(far()).toBe(before);
  for (let v = 3; v < 15; v++) f.update(c, null, Infinity, look(v % 2 === 1, v));
  expect(far()).toBe(before);
  f.update(c, null, Infinity, look(true, 40));
  expect(far()).toBe(0);
});

it('tells the graphics card of many changed trees in few pieces, with all of them in there', () => {
  const f = new Forest(row(400), false);
  f.update(camera(0), null);
  const meshes = f.group.children as THREE.InstancedMesh[];
  const before = meshes.map((m) => (m.instanceMatrix.clearUpdateRanges(), m.instanceMatrix.array.slice()));
  f.update(camera(300), null);
  let pieces = 0;
  meshes.forEach(({ instanceMatrix: a, count }, i) => {
    pieces += a.updateRanges.length;
    for (let k = 0; k < count * 16; k++) if (a.array[k] !== before[i][k]) expect(a.updateRanges.some((r) => k >= r.start && k < r.start + r.count)).toBe(true);
  });
  expect(pieces).toBeGreaterThan(0);
  expect(pieces).toBeLessThanOrEqual(meshes.length * 2);
});

it('finds trees that come out of the haze as the camera goes on, or as the haze lifts', () => {
  const f = new Forest(row(400), false);
  const last = () => all(f).at(-1)!;
  for (let x = 0; x <= 500; x += 7) {
    f.update(camera(x), null, 600);
    expect(last()).toBeGreaterThan(x + 540);
  }
  for (let haze = 600; haze <= 1200; haze += 40) {
    f.update(camera(500), null, haze);
    expect(last()).toBeGreaterThan(500 + haze - 60);
  }
});

it('draws fewer in full once graphics drop to low, without waiting for the camera to move', () => {
  const f = new Forest(row(400), false);
  f.update(camera(1000), null);
  f.setLow();
  f.update(camera(1000), null);
  expect(drawn(f).full.length).toBeGreaterThan(0);
  expect(drawn(f).full.every((x) => Math.abs(x - 1000) < FULL_LOW_M)).toBe(true);
});

it('keeps the simple versions cheap: there are thousands of them', () => {
  const f = new Forest(row(8), false);
  const tris = (full: boolean) =>
    (f.group.children as THREE.InstancedMesh[]).filter((m) => m.castShadow === full).map((m) => m.geometry.getAttribute('position').count / 3);
  expect(Math.max(...tris(false))).toBeLessThanOrEqual(80);
  expect(Math.max(...tris(true))).toBeLessThanOrEqual(600);
});

it('draws the farthest without a trunk, in fewer triangles still, and none beyond the haze', () => {
  const f = new Forest(row(400), false);
  const c = camera(-10);
  f.update(c, null);
  const meshes = () => (f.group.children as THREE.InstancedMesh[]).filter((m) => m.visible);
  const [trees, trunks] = [true, false].map((crown) => meshes().filter((m) => !!m.instanceColor === crown).reduce((n, m) => n + m.count, 0));
  expect(trees).toBe(400);
  expect(trunks).toBe(row(400).filter((t) => t.x + 10 < FAR_M).length);
  f.update(c, null, 1000);
  expect(all(f).at(-1)).toBeLessThan(1100);
});

it('keeps round tops and evergreens out of each other, but lets a wood of one sort grow together', () => {
  const t = new Thicket();
  t.add(0, 0, 5, 'round');
  // plenty of room, a squeeze, and none; on every side, whichever square it falls in
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    expect(t.fit(x * 12, z * 12, 4, 'pointed')).toBe(1);
    const tight = t.fit(x * 8.4, z * 8.4, 4, 'pointed');
    expect(tight).toBeCloseTo(0.75);
    expect(5 + tight * 4).toBeLessThan(8.4);
    expect(t.fit(x * 6, z * 6, 4, 'pointed')).toBe(0);
    expect(t.fit(x * 2, z * 2, 4, 'round')).toBe(1);
  }
});

it('keeps bamboo clear of every other sort, and them of it, with a gap you can see', () => {
  for (const [first, then] of [['bamboo', 'round'], ['bamboo', 'pointed'], ['round', 'bamboo'], ['pointed', 'bamboo']] as const) {
    const t = new Thicket();
    t.add(0, 0, 3, first);
    const tight = t.fit(7, 0, 4, then);
    expect(tight).toBeGreaterThan(0);
    expect(7 - 3 - tight * 4).toBeGreaterThan(1);
    expect(t.fit(4, 0, 4, then)).toBe(0);
    expect(t.fit(1, 0, 4, first)).toBe(1);
  }
});

it('has bamboo in groves of its own, by its share of the wood', () => {
  const woods = WOODS.jade;
  const [bamboo, tree] = [woods.find((w) => w.kind === 'bamboo')!, woods[0]];
  let [n, all, alike] = [0, 0, 0];
  for (let x = 0; x < 3000; x += 11)
    for (let z = 0; z < 3000; z += 11) {
      const here = inGroves(tree, woods, x, z, 0.5) === bamboo;
      // it's up to the spot, not to what was to grow there
      expect(inGroves(bamboo, woods, x, z, 0.5) === bamboo).toBe(here);
      all++;
      if (!here) continue;
      n++;
      if (inGroves(tree, woods, x + 6, z, 0.5) === bamboo) alike++;
    }
  expect(Math.abs((n / all) * 100 - bamboo.share)).toBeLessThan(2);
  expect(alike / n).toBeGreaterThan(0.7);
  expect(inGroves(tree, WOODS.lake, 0, 0, 0.5)).toBe(tree);
});

describe.each(ROUTE_IDS)('%s woods', (id) => {
  it('mixes every kind of tree, by its share', () => {
    const woods = WOODS[id];
    expect(woods.reduce((sum, w) => sum + w.share, 0)).toBe(100);
    for (const w of woods) {
      const got = Array.from({ length: 1000 }, (_, i) => pickWood(woods, i / 1000)).filter((x) => x === w).length;
      expect(Math.abs(got - w.share * 10)).toBeLessThanOrEqual(1);
    }
    expect(woods.map((w) => w.kind).sort()).toEqual(TREE_KINDS.filter((k) => k !== 'bamboo').sort());
  });
});
