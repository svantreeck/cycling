import * as THREE from 'three/webgpu';
import { InShade, MOST, SOFT } from './inShade';
import { canopy, type TreeSpec } from './trees';

const color = new THREE.Color();
const tree = (x: number, z: number, more: Partial<TreeSpec> = {}): TreeSpec => ({ kind: 'broadleaf', x, y: 0, z, h: 10, girth: 1, rot: 0, color, ...more });
/** a sun over +x, this many degrees up */
const sun = (up: number) => new THREE.Vector3(Math.cos((up * Math.PI) / 180), Math.sin((up * Math.PI) / 180), 0);
const steady = (n: number) => (Math.sin(n * 127.1) * 43758.5453) % 1;

it('leaves a tree by itself in the sun, and those with others only behind or beside them', () => {
  const t = tree(0, 0);
  expect(new InShade([t], sun(20)).upTo(t)).toBe(0);
  expect(new InShade([t, tree(-6, 0), tree(4, 12), tree(4, -12)], sun(20)).upTo(t)).toBe(0);
});

it('has the shade of another end lower down the further off that is, and the higher the sun stands', () => {
  const t = tree(0, 0);
  const behind = (x: number, up: number) => new InShade([t, tree(x, 0, { h: 12 })], sun(up)).upTo(t);
  const near = [6, 12, 18, 24].map((x) => behind(x, 20));
  for (let i = 1; i < near.length; i++) expect(near[i]).toBeLessThan(near[i - 1]);
  // about where a line from the sun over the other's top meets it
  expect(near[1]).toBeGreaterThan((12 - 12 * Math.tan((20 * Math.PI) / 180)) / 10 - 0.25 + SOFT / 2);
  expect(near[1]).toBeLessThan((12 * 1.05 - 12 * Math.tan((20 * Math.PI) / 180)) / 10 + SOFT / 2);
  expect(behind(12, 45)).toBeLessThan(near[1]);
  expect(behind(40, 45)).toBe(0);
});

it('has a hill with trees on it shade more, and one below less', () => {
  const t = tree(0, 0);
  const with_ = (y: number) => new InShade([t, tree(12, 0, { y })], sun(20)).upTo(t);
  expect(with_(5)).toBeGreaterThan(with_(0));
  expect(with_(-3)).toBeLessThan(with_(0));
  expect(with_(40)).toBe(MOST);
});

it('leaves only the tops in the sun within a wood at dusk, and all of its sunny edge', () => {
  const all = Array.from({ length: 900 }, (_, i) => tree((i % 30) * 6 + steady(i) * 2, Math.floor(i / 30) * 6 + steady(i + 0.5) * 2, { h: 9 + steady(i + 0.2) * 2 }));
  const shade = new InShade(all, sun(18));
  const some = (of: (t: TreeSpec) => boolean) => {
    const lines = all.filter((t) => of(t) && t.z > 30 && t.z < 150).map((t) => shade.upTo(t));
    return lines.reduce((a, b) => a + b) / lines.length;
  };
  expect(some((t) => t.x < 140)).toBeGreaterThan(0.75);
  expect(some((t) => t.x > 172)).toBeLessThan(0.3);
});

it('misses none of those in the way, wherever the wood stands', () => {
  const luck = (n: number) => Math.abs(steady(n));
  const wood = (dx: number, dz: number) => Array.from({ length: 300 }, (_, i) => tree(luck(i) * 90 + dx, luck(i + 0.3) * 90 + dz, { h: 5 + luck(i + 0.6) * 12, y: luck(i + 0.8) * 6, kind: (['pine', 'spruce', 'broadleaf', 'birch', 'bamboo'] as const)[i % 5] }));
  const light = new THREE.Vector3(-0.5, 0.32, 0.7).normalize();
  const lines = [[0, 0], [3.7, -11.2], [-5000.4, 7.9]].map(([dx, dz]) => {
    const all = wood(dx, dz);
    const shade = new InShade(all, light);
    return all.map((t) => shade.upTo(t));
  });
  for (const other of lines.slice(1)) other.forEach((line, i) => expect(line).toBeCloseTo(lines[0][i], 4));
  expect(lines[0].filter((line) => line > 0).length).toBeGreaterThan(100);
  // none reaches further than it's looked for
  expect(Math.max(...wood(0, 0).map((t) => canopy(t.kind, t.h, t.girth)))).toBeLessThan(8);
});
