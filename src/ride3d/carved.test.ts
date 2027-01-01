import * as THREE from 'three/webgpu';
import { keepers } from './card';
import { carvingLive } from './carved';
import { CARVED } from './carvedPictures';
import { barrels, carvedInSteps, clad, LAID, pierStones, PX, SPAN_M, TILE_ENDS, TURNS, wallStones, type Covering } from './coverings';
import { brushwork, pen } from './pretend';
import { finish } from './steps';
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

it('has each picture painted once: ahead of time, or at once for whoever asks before that', () => {
  carvingLive.on = true;
  const map = () => clad('clay').map;
  const ahead = carvedInSteps();
  // it has only begun
  ahead.next();
  const early = map();
  finish(ahead);
  expect(map()).toBe(early);
  const { strokes } = brushwork;
  for (const of of CARVED) clad(of);
  finish(carvedInSteps());
  expect(brushwork.strokes).toBe(strokes);
  // a lost graphics card takes them all
  for (const forget of keepers) forget();
  expect(map()).not.toBe(early);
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

it.each(['clay', 'kawara'] as const)('lays half-round tiles (%s), whose ends show along the eaves: dark under the round ones, light in the channels', (of) => {
  // what's seen in the end, at a spot of the picture: the last one painted there
  const painted: [number, number, number, number, string][] = [];
  const g = { fillStyle: '', fillRect: (x: number, y: number, w: number, h: number) => void painted.push([x, y, w, h, g.fillStyle]) };
  finish(barrels(of, g as never, () => 0.5, (bulge) => (bulge > 0 ? 1 : 0.5)));
  const at = (x: number, y: number) => painted.filter(([x0, y0, w, h]) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h).at(-1)![4];
  const { cols, round } = LAID[of];
  const wide = PX / cols;
  const y = PX * (1 - (TILE_ENDS[0] + TILE_ENDS[1]) / 2);
  for (const i of [0, 4, 7]) {
    expect(at((i + round / 2) * wide, y)).toMatch(/^rgba\(25/);
    expect(at((i + (1 + round) / 2) * wide, y)).toMatch(/^rgb\(|^rgba\(255/);
  }
  // no spot is left without a tile
  for (let x = 0; x < PX; x += 3) for (let up = 0; up < PX; up += 3) expect(at(x + 0.5, up + 0.5)).toBeTruthy();
});
