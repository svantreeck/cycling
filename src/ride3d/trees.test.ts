import * as THREE from 'three';
import { ROUTE_IDS } from '../game/routes';
import { Forest, FULL_LOW_M, FULL_M, pickWood, Thicket, TREE_KINDS, WOODS, type TreeSpec } from './trees';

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
      // it kept its own colour wherever it was moved to
      expect(c.r).toBeCloseTo(x / 5 / 400, 5);
      out[mesh.castShadow ? 'full' : 'simple'].push(x);
    }
  });
  out.full.sort((a, b) => a - b);
  out.simple.sort((a, b) => a - b);
  return out;
}

it('draws every tree once, the near ones in full, wherever the camera goes', () => {
  const f = new Forest(row(400), false);
  for (const x of [0, 30, 60, 1000, 1995, 400, -5000]) {
    f.update(x, 0);
    const { full, simple } = drawn(f);
    expect([...full, ...simple].sort((a, b) => a - b)).toEqual(row(400).map((t) => t.x));
    expect(full).toEqual(row(400).map((t) => t.x).filter((tx) => Math.abs(tx - x) < FULL_M));
  }
});

it('draws fewer in full once graphics drop to low, without waiting for the camera to move', () => {
  const f = new Forest(row(400), false);
  f.update(1000, 0);
  f.setLow();
  f.update(1000, 0);
  expect(drawn(f).full.every((x) => Math.abs(x - 1000) < FULL_LOW_M)).toBe(true);
});

it('keeps the simple versions cheap: there are thousands of them', () => {
  const f = new Forest(row(8), false);
  const tris = (full: boolean) =>
    (f.group.children as THREE.InstancedMesh[]).filter((m) => m.castShadow === full).map((m) => m.geometry.getAttribute('position').count / 3);
  expect(Math.max(...tris(false))).toBeLessThanOrEqual(80);
  expect(Math.max(...tris(true))).toBeLessThanOrEqual(560);
});

it('keeps round tops and evergreens out of each other, but lets a wood of one sort grow together', () => {
  const t = new Thicket();
  t.add(0, 0, 5, false);
  // plenty of room, a squeeze, and none; on every side, whichever square it falls in
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    expect(t.fit(x * 12, z * 12, 4, true)).toBe(1);
    const tight = t.fit(x * 8.4, z * 8.4, 4, true);
    expect(tight).toBeCloseTo(0.75);
    expect(5 + tight * 4).toBeLessThan(8.4);
    expect(t.fit(x * 6, z * 6, 4, true)).toBe(0);
    expect(t.fit(x * 2, z * 2, 4, false)).toBe(1);
  }
});

describe.each(ROUTE_IDS)('%s woods', (id) => {
  it('mixes every kind of tree, by its share', () => {
    const woods = WOODS[id];
    expect(woods.reduce((sum, w) => sum + w.share, 0)).toBe(100);
    for (const w of woods) {
      const got = Array.from({ length: 1000 }, (_, i) => pickWood(woods, i / 1000)).filter((x) => x === w).length;
      expect(Math.abs(got - w.share * 10)).toBeLessThanOrEqual(1);
    }
    expect(woods.map((w) => w.kind).sort()).toEqual([...TREE_KINDS].sort());
  });
});
