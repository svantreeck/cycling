import * as THREE from 'three/webgpu';
import { carvingLive } from './carved';
import { clad, pierStones, PX, SPAN_M, TURNS, wallStones, type Covering } from './coverings';
import { pen } from './pretend';
import { fitted, pier } from './walls';
import { written } from './written';

beforeEach(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
afterEach(() => {
  carvingLive.on = false;
  vi.unstubAllGlobals();
});

const pictures = (code: string) => code.match(/texture_2d\b/g)?.length ?? 0;
const looks = (code: string) => code.match(/textureSample\w*\(/g)?.length ?? 0;

it('works out which way stone faces from its picture, without another picture, and only on ultra', async () => {
  // all made first: `written` takes the pretend page away
  const before = clad('stone');
  carvingLive.on = true;
  const mat = clad('stone');
  const plaster = clad('plaster');
  const plain = (await written(before)).fragment;
  const { fragment } = await written(mat);
  expect(pictures(fragment)).toBe(pictures(plain));
  expect(looks(fragment)).toBe(looks(plain) + 2);
  expect(fragment).toContain('carvedFaces');
  // plaster has nothing to show
  expect((await written(plaster)).fragment).not.toContain('carvedFaces');
  carvingLive.on = false;
  expect((await written(mat)).fragment).not.toContain('carvedFaces');
});

/** where the joints are in each row of a picture, 0…1 */
function jointsOf(lay: typeof wallStones) {
  const rows = new Map<number, number[]>();
  let s = 7;
  lay(() => (s = (s * 16807) % 2147483647) / 2147483647, (x, y) => rows.set(y, [...(rows.get(y) ?? []), (x / PX) % 1]));
  return [...rows.values()];
}
const off = (a: number, b: number) => Math.abs(((a - b + 1.5) % 1) - 0.5);

it('has a joint in every other row where a wall can turn, and the middle of a stone in the rows between', () => {
  const every = TURNS.stone!.every / SPAN_M;
  jointsOf(wallStones).forEach((joints, j) => {
    for (let at = 0; at < 0.999; at += every) {
      const nearest = Math.min(...joints.map((x) => off(x, at)));
      if (j % 2) expect(nearest).toBeGreaterThan(0.03);
      else expect(nearest).toBeCloseTo(0);
    }
  });
});

it('lays the stones of a pillar round its corners: no joint comes near one', () => {
  for (const joints of jointsOf(pierStones)) for (const x of joints) for (const corner of [0, 0.25, 0.5, 0.75]) expect(off(x, corner)).toBeGreaterThan(0.08);
  const uv = pier(0.7, [1, 3], 0.4).getAttribute('uv');
  // the four sides are one after the other in the picture
  const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
  expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(1);
});

/** what of the picture is at a wall's corners: along it, and how much further up on its ends than on its front */
function cornersOf(of: Covering, w: number, d: number, front = false) {
  const g = fitted(new THREE.BoxGeometry(w, 2, d), 0, { of, w, d, front });
  const [p, n, uv] = ['position', 'normal', 'uv'].map((a) => g.getAttribute(a));
  const out: { end: boolean; along: number; up: number }[] = [];
  for (let i = 0; i < p.count; i++) if (Math.abs(n.getY(i)) < 0.5) out.push({ end: Math.abs(n.getX(i)) > 0.5, along: uv.getX(i) * SPAN_M, up: uv.getY(i) * SPAN_M - p.getY(i) });
  return out;
}

it.each([['brick', 7.3, 5.9], ['stone', 8.11, 6.02], ['brick', 0.85, 0.95], ['stone', 2.1, 1]] as const)('turns the corners of %s, %d by %d m, where its picture can, a row further up on the ends', (of, w, d) => {
  const { every, row } = TURNS[of]!;
  for (const front of [false, true])
    for (const { end, along, up } of cornersOf(of, w, d, front)) {
      if ((end ? d : w) >= 0.9) expect(Math.abs(along / every - Math.round(along / every))).toBeLessThan(1e-4);
      if ((end ? d : w) >= 0.9) expect(up).toBeCloseTo(end === front ? 0 : row);
    }
});
