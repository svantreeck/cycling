import type * as THREE from 'three/webgpu';
import { LOOKS, WILD, type Habit, type Level, type Look } from './crowns';
import { ballOf } from './forest';
import { PLANTED } from './garden';
import { Goes, Of, REACH, ROLLS, SINK, STIFF } from './leafage';
import { canopy, TREE_KINDS, type TreeSpec } from './trees';

/** the corners of a shape: what each is part of, where it is now (0) or once the next shape takes over (1), and how far from there it's drawn, as you see it */
function corners(g: THREE.BufferGeometry, t: 0 | 1) {
  const [at, off, facing, axis] = ['position', 'off', 'facing', 'axis'].map((name) => {
    const { array, count } = g.getAttribute(name);
    const most = array instanceof Int16Array ? 32_767 : 127;
    return Array.from({ length: count }, (_, i) => Array.from(array.slice(i * 4, i * 4 + 4), (v) => v / most));
  });
  return at.map((p, i) => {
    const code = Math.round(facing[i][3] * 127) % STIFF;
    const [of, goes] = [code % 4, Math.floor(code / 4)];
    const sinks = goes === Goes.Tuft ? Math.floor(Math.round(axis[i][3] * 127 + 127) / ROLLS) * SINK : 0;
    const spot = [0, 1, 2].map((k) => p[k] * REACH + t * (goes === Goes.Nowhere ? axis[i][k] * off[i][2] : -facing[i][k] * sinks));
    const o = goes === Goes.Tuft ? off[i].slice(t * 2, t * 2 + 2) : goes === Goes.Sheet ? [Math.hypot(off[i][0], off[i][2]), off[i][1]] : [0, 0];
    return { of, goes, spot, o };
  });
}

/** its tufts: where each is, and how far it reaches to either side, up and down */
function tufts(g: THREE.BufferGeometry, t: 0 | 1) {
  const all = new Map<string, { spot: number[]; box: number[] }>();
  corners(g, t).forEach(({ goes, spot, o: [x, y] }, i) => {
    if (goes !== Goes.Tuft) return;
    const at = g.getAttribute('position').array;
    const key = [0, 1, 2].map((k) => at[i * 4 + k]).join() + g.getAttribute('axis').array[i * 4];
    const has = all.get(key) ?? { spot, box: [x, x, y, y] };
    all.set(key, has);
    const { box } = has;
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)];
  });
  return [...all.values()];
}

type Case = [name: string, kind: TreeSpec['kind'], look: Look, habit: Habit];
const looks: Case[] = [
  ...TREE_KINDS.flatMap((kind) => LOOKS[kind].map((look, i): Case => [`${kind} ${i + 1}`, kind, look, WILD])),
  ...Object.entries(PLANTED).map(([kind, { as, looks }]): Case => [kind, kind as TreeSpec['kind'], looks[0], as]),
];

describe.each(looks)('%s', (_, kind, look, { steps, ends }) => {
  const shapes = steps.map((level, i) => look(level, steps[i + 1] ?? level).shape());
  const wild = kind in LOOKS;

  it('has fewer triangles the further off it is: there are thousands of the last ones', () => {
    const most: Record<Level, number> = { 0: 10_000, 1: 4600, 2: 1850, 3: 460, 4: 170, 5: 90, 6: 20, 7: 4 };
    const tris = shapes.map((g) => g.index!.count / 3);
    tris.forEach((n, i) => {
      expect(n, `shape ${steps[i]}`).toBeLessThanOrEqual(most[steps[i]]);
      if (i) expect(n).toBeLessThan(tris[i - 1]);
    });
    expect(ends.length).toBe(steps.length);
    expect(look('shade').tris).toBeLessThan(400);
    expect(look('far shade').tris).toBeLessThan(120);
  });

  it('has a color all over: a corner that went wrong would be black', () => {
    for (const g of shapes) {
      const { array } = g.getAttribute('shade');
      for (let i = 0; i < array.length; i += 4) expect(Math.max(...array.slice(i, i + 3))).toBeGreaterThan(20);
    }
  });

  it('bends in the wind, but for the tree with lights on it, as those stay where they are', () => {
    for (const g of [...shapes, look('shade').shape()]) {
      const { array, count } = g.getAttribute('facing');
      for (let i = 0; i < count; i++) expect(array[i * 4 + 3] >= STIFF, `corner ${i}`).toBe(kind === 'fir');
    }
  });

  it('stands on the ground, as tall as it says, and reaches about as far as it was given room for', () => {
    // some of what's planted goes on into the ground
    const [deep, low, high] = wild ? [-0.06, 1, 1.42] : [-0.4, 0.85, 1.25];
    const room = canopy(kind, 1, 1);
    const ball = ballOf({ kind, h: 10, girth: 1 }) / 10;
    for (const g of [...shapes.filter((_g, i) => steps[i] < 6), look('shade').shape(), look('far shade').shape()]) {
      const all = corners(g, 0);
      const ys = all.map(({ spot, o }) => spot[1] + o[1]);
      expect(Math.min(...ys)).toBeLessThan(wild ? 0.01 : 0.13);
      expect(Math.min(...ys)).toBeGreaterThan(deep);
      expect(Math.max(...ys)).toBeGreaterThan(low);
      expect(Math.max(...ys)).toBeLessThan(high);
      const wide = all.map(({ spot, o }) => Math.hypot(spot[0], spot[2]) + Math.abs(o[0]));
      expect(Math.max(...wide)).toBeLessThan(wild ? room * 1.45 : Math.max(room * 1.55, ball + 0.1));
      expect(Math.max(...wide)).toBeGreaterThan(room * (wild ? 0.8 : 0.65));
    }
  });

  it('turns into the next shape on the way there: each tuft of that is one of its own, and the others have gone', () => {
    for (let i = 0; steps[i + 1] < 5; i++) {
      const [level, mine, next] = [steps[i], tufts(shapes[i], 1), tufts(shapes[i + 1], 0)];
      // a willow's clumps become strands
      if (!mine.length || !next.length || kind === 'willow') continue;
      const left = new Set(mine);
      let found = 0;
      for (const t of next) {
        const same = mine.find((m) => left.has(m) && t.spot.every((v, k) => Math.abs(v - m.spot[k]) < (wild ? 0.006 : 0.08)) && t.box.every((v, k) => Math.abs(v - m.box[k]) < 0.004 + Math.abs(v) * (wild ? 0.08 : 0.25)));
        if (!same) continue;
        left.delete(same);
        found++;
      }
      // but for what's dark inside
      expect(found / next.length, `shape ${steps[i + 1]}`).toBeGreaterThan(0.7);
      for (const { box: [x0, x1, y0, y1] } of left) expect(Math.max(x1 - x0, y1 - y0), `shape ${level}`).toBeLessThan(found === next.length ? 0.004 : 2);
    }
  });

  if (wild)
    it('has wood in the shapes that are seen from near enough', () => {
      const wooden = kind === 'bamboo' ? Of.Second : Of.Wood;
      shapes.slice(0, 6).forEach((g) => expect(corners(g, 0).some(({ of }) => of === wooden)).toBe(true));
    });
});
