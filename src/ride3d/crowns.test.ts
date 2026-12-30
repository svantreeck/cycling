import type * as THREE from 'three/webgpu';
import { ENDS, LOOKS, type Level, type Look } from './crowns';
import { Goes, Of, REACH, ROLLS, SINK } from './leafage';
import { canopy, TREE_KINDS } from './trees';

/** the corners of a shape: what each is part of, where it is now (0) or once the next shape takes over (1), and how far from there it's drawn, as you see it */
function corners(g: THREE.BufferGeometry, t: 0 | 1) {
  const [at, off, facing, axis] = ['position', 'off', 'facing', 'axis'].map((name) => {
    const { array, count } = g.getAttribute(name);
    const most = array instanceof Int16Array ? 32_767 : 127;
    return Array.from({ length: count }, (_, i) => Array.from(array.slice(i * 4, i * 4 + 4), (v) => v / most));
  });
  return at.map((p, i) => {
    const code = Math.round(facing[i][3] * 127);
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
    const has = all.get(key) ?? { spot, box: [0, 0, 0, 0] };
    all.set(key, has);
    const { box } = has;
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)];
  });
  return [...all.values()];
}

const looks = TREE_KINDS.flatMap((kind) => LOOKS[kind].map((look, i) => [`${kind} ${i + 1}`, kind, look] as [string, (typeof TREE_KINDS)[number], Look]));

describe.each(looks)('%s', (_, kind, look) => {
  const shapes = ENDS.map((_end, level) => look(level as Level).shape());

  it('has fewer triangles the further off it is: there are thousands of the last ones', () => {
    const most = [10_000, 4600, 1800, 360, 170, 90, 14, 4];
    const tris = shapes.map((g) => g.index!.count / 3);
    tris.forEach((n, i) => {
      expect(n, `shape ${i}`).toBeLessThanOrEqual(most[i]);
      if (i) expect(n).toBeLessThan(tris[i - 1]);
    });
    expect(look('shade').tris).toBeLessThan(400);
    expect(look('far shade').tris).toBeLessThan(120);
  });

  it('stands on the ground, as tall as it says, and reaches about as far as it was given room for', () => {
    for (const g of [...shapes.slice(0, 6), look('shade').shape(), look('far shade').shape()]) {
      const all = corners(g, 0);
      const ys = all.map(({ spot, o }) => spot[1] + o[1]);
      expect(Math.min(...ys)).toBeLessThan(0.01);
      expect(Math.min(...ys)).toBeGreaterThan(-0.06);
      expect(Math.max(...ys)).toBeGreaterThan(1);
      expect(Math.max(...ys)).toBeLessThan(1.42);
      const wide = all.map(({ spot, o }) => Math.hypot(spot[0], spot[2]) + Math.abs(o[0]));
      expect(Math.max(...wide)).toBeLessThan(canopy(kind, 1, 1) * 1.45);
      expect(Math.max(...wide)).toBeGreaterThan(canopy(kind, 1, 1) * 0.8);
    }
  });

  it('turns into the next shape on the way there: each tuft of that is one of its own, and the others have gone', () => {
    for (let level = 0; level < 4; level++) {
      const [mine, next] = [tufts(shapes[level], 1), tufts(shapes[level + 1], 0)];
      if (!mine.length) continue;
      const left = new Set(mine);
      let found = 0;
      for (const t of next) {
        const same = mine.find((m) => left.has(m) && t.spot.every((v, k) => Math.abs(v - m.spot[k]) < 0.006) && t.box.every((v, k) => Math.abs(v - m.box[k]) < 0.004 + Math.abs(v) * 0.08));
        if (!same) continue;
        left.delete(same);
        found++;
      }
      // but for what's dark inside
      expect(found / next.length, `shape ${level + 1}`).toBeGreaterThan(0.7);
      for (const { box } of [...left]) expect(Math.max(...box.map(Math.abs)), `shape ${level}`).toBeLessThan(found === next.length ? 0.002 : 1);
    }
  });

  it('has wood in the shapes that are seen from near enough', () => {
    const wooden = kind === 'bamboo' ? Of.Second : Of.Wood;
    shapes.slice(0, 6).forEach((g) => expect(corners(g, 0).some(({ of }) => of === wooden)).toBe(true));
  });
});
