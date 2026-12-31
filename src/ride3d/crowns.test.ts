import * as THREE from 'three/webgpu';
import { LOOKS, WILD, type Habit, type Level, type Look } from './crowns';
import { ballOf } from './forest';
import { PLANTED } from './garden';
import { DEEP, Goes, Of, REACH, ROLLS, SINK, STIFF } from './leafage';
import { canopy, TREE_KINDS, type TreeSpec } from './trees';

/** the corners of a shape: what each is part of, where it is now (0) or once the next shape takes over (1), how far from there it's drawn, as you see it: across, up, and toward you; and how easily snow lies there */
function corners(g: THREE.BufferGeometry, t: 0 | 1) {
  const [at, off, facing, axis] = ['position', 'off', 'facing', 'axis'].map((name) => {
    const { array, count } = g.getAttribute(name);
    const most = array instanceof Int16Array ? 32_767 : 127;
    return Array.from({ length: count }, (_, i) => Array.from(array.slice(i * 4, i * 4 + 4), (v) => v / most));
  });
  return at.map((p, i) => {
    const code = Math.round(facing[i][3] * 127) % STIFF;
    const [of, goes] = [code % 4, Math.floor(code / 4)];
    const [stays, sheet] = [goes === Goes.Nowhere, goes === Goes.Sheet];
    const sinks = stays || sheet ? 0 : Math.floor(Math.round(axis[i][3] * 127 + 127) / ROLLS) * SINK;
    const spot = [0, 1, 2].map((k) => p[k] * REACH + t * (stays ? axis[i][k] * off[i][2] : -facing[i][k] * sinks));
    const [a, b, c, d] = off[i];
    const o = stays ? [0, 0, 0] : sheet ? [a + d * t, b, c] : [...(t ? [c, d] : [a, b]), 0];
    return { of, goes, spot, o, facing: facing[i], axis: axis[i], snow: stays ? axis[i][3] + d * t : sheet ? axis[i][3] * DEEP : null };
  });
}
type Corner = ReturnType<typeof corners>[0];
const isTuft = ({ goes }: Corner) => goes !== Goes.Nowhere && goes !== Goes.Sheet;

/** its tufts: where each is, what it's part of, and how far it reaches to either side, up and down */
function tufts(g: THREE.BufferGeometry, t: 0 | 1) {
  const all = new Map<string, { spot: number[]; of: Of; box: number[] }>();
  corners(g, t).forEach((c, i) => {
    if (!isTuft(c)) return;
    const { spot, of, o: [x, y] } = c;
    const at = g.getAttribute('position').array;
    const key = [0, 1, 2].map((k) => at[i * 4 + k]).join() + g.getAttribute('axis').array[i * 4] + of;
    const has = all.get(key) ?? { spot, of, box: [x, x, y, y] };
    all.set(key, has);
    const { box } = has;
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)];
  });
  return [...all.values()];
}
const wide = ({ box: [x0, x1, y0, y1] }: { box: number[] }) => Math.max(x1 - x0, y1 - y0);

const V = (v: number[]) => new THREE.Vector3(...(v as [number, number, number]));
/** each triangle of a shape: twice its area, as much of it as faces you, and what it's of. What stays where it is faces the way it says, and the rest is seen from there */
function triangles(g: THREE.BufferGeometry, t: 0 | 1, from = new THREE.Vector3(0.6, 0, 0.8)) {
  const all = corners(g, t);
  const { array } = g.index!;
  return Array.from({ length: array.length / 3 }, (_, i) => {
    const three = [0, 1, 2].map((k) => all[array[i * 3 + k]]);
    const [a, b, c] = three.map(({ goes, spot, o, axis }) => {
      if (goes !== Goes.Sheet) return goes === Goes.Nowhere ? V(spot) : V(o);
      const up = V(axis).normalize();
      const right = up.clone().cross(from).normalize();
      return V(spot).addScaledVector(right, o[0]).addScaledVector(up, o[1]).addScaledVector(right.clone().cross(up), o[2]);
    });
    const area = b.sub(a).cross(c.sub(a));
    const [{ goes, of }] = three;
    const toward = goes === Goes.Nowhere ? three.reduce((n, { facing }) => n.add(V(facing)), new THREE.Vector3()).normalize() : goes === Goes.Sheet ? from : new THREE.Vector3(0, 0, 1);
    return { goes, of, area: area.length(), front: area.dot(toward) };
  });
}

type Case = [name: string, kind: TreeSpec['kind'], look: Look, habit: Habit];
const looks: Case[] = [
  ...TREE_KINDS.flatMap((kind) => LOOKS[kind].map((look, i): Case => [`${kind} ${i + 1}`, kind, look, WILD])),
  ...Object.entries(PLANTED).map(([kind, { as, looks }]): Case => [kind, kind as TreeSpec['kind'], looks[0], as]),
];

describe.each(looks)('%s', (_, kind, look, { steps, ends }) => {
  const shapes = steps.map((level, i) => look(level, steps[i + 1] ?? level).shape());
  const wild = kind in LOOKS;

  it('has fewer triangles the further off it is: there are thousands of the last trees, and dozens of what is planted', () => {
    const most: Record<Level, number> = wild ? { 0: 10_000, 1: 4600, 2: 1500, 3: 640, 4: 210, 5: 90, 6: 20, 7: 4 } : { 0: 8000, 1: 3700, 2: 2000, 3: 700, 4: 340, 5: 0, 6: 36, 7: 0 };
    const tris = shapes.map((g) => g.index!.count / 3);
    tris.forEach((n, i) => {
      expect(n, `shape ${steps[i]}`).toBeLessThanOrEqual(most[steps[i]]);
      if (i) expect(n).toBeLessThanOrEqual(tris[i - 1] * (wild ? 0.95 : 1));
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
      const out = all.map(({ spot, o }) => Math.hypot(spot[0], spot[2]) + Math.hypot(o[0], o[2]));
      expect(Math.max(...out)).toBeLessThan(wild ? room * 1.45 : Math.max(room * 1.6, ball + 0.1));
      expect(Math.max(...out)).toBeGreaterThan(room * (wild ? 0.8 : 0.65));
    }
  });

  it('shows you its lit side: what is wound the wrong way round is as dark as the underside of a leaf', () => {
    for (const [i, g] of shapes.entries())
      for (const t of [0, 1] as const) {
        const all = triangles(g, t);
        const sum = all.reduce((n, { area }) => n + area, 0);
        // the hem of a pine's bough may curl under, and a palm's leaflets hang either way
        const wrong = all.reduce((n, { area, front }) => n + (front < -area * 0.05 ? area : 0), 0);
        expect(wrong / sum, `shape ${steps[i]}, ${t}`).toBeLessThan(0.02);
      }
  });

  it('turns into the next shape on the way there: each tuft of that is one of its own, and the others have gone', () => {
    for (let i = 0; steps[i + 1] < (wild ? 6 : 7); i++) {
      const [mine, next] = [tufts(shapes[i], 1), tufts(shapes[i + 1], 0)].map((all) => all.filter((x) => wide(x) > 0.004));
      // a hedge's last few roses have to stand out from it
      if (kind === 'roseHedge' && steps[i] === 4) continue;
      const left = new Set(mine);
      for (const t of next) {
        const same = mine.find((m) => left.has(m) && m.of === t.of && t.spot.every((v, k) => Math.abs(v - m.spot[k]) < 0.03) && t.box.every((v, k) => Math.abs(v - m.box[k]) < 0.006 + Math.abs(v) * 0.1));
        if (same) left.delete(same);
      }
      expect(left.size / Math.max(1, mine.length), `shape ${steps[i]}`).toBeLessThan(0.1);
      // there's what's dark inside, too
      expect(next.length - mine.length, `shape ${steps[i + 1]}`).toBeLessThanOrEqual(next.length * 0.15);
    }
  });

  if (wild)
    it('has wood in the shapes that are seen from near enough', () => {
      const wooden = kind === 'bamboo' ? Of.Second : Of.Wood;
      shapes.slice(0, 6).forEach((g) => expect(corners(g, 0).some(({ of }) => of === wooden)).toBe(true));
    });

  if (kind === 'willow')
    it('has strands that hang as low in every shape as up close, so none of them grows as you come near', () => {
      /** how far down each of them goes, by where it hangs */
      const tips = (g: THREE.BufferGeometry) => {
        const low = new Map<string, number>();
        for (const { goes, spot: [x, y, z], o, axis } of corners(g, 0)) {
          if (goes !== Goes.Tuft || axis[1] > -0.999) continue;
          const key = [x, z].map((v) => v.toFixed(3)).join();
          low.set(key, Math.min(low.get(key) ?? 1, y + o[1] * axis[1]));
        }
        return low;
      };
      const near = tips(shapes[0]);
      expect(near.size).toBe(92);
      shapes.slice(1, 5).forEach((g, i) => {
        const here = tips(g);
        expect(here.size, `shape ${steps[i + 1]}`).toBeGreaterThan(20);
        for (const [key, y] of here) expect(Math.abs(y - near.get(key)!), `shape ${steps[i + 1]}, ${key}`).toBeLessThan(0.012);
      });
    });

  if (['fruit', 'roseHedge', 'bush', 'hydrangea'].includes(kind))
    it('has all its flowers or fruit from near and far, or it would seem to bloom as you come near', () => {
      const n = shapes.map((g) => tufts(g, 0).filter(({ of }) => of === Of.Second).length);
      expect(new Set(n.slice(0, -1)).size).toBe(1);
      expect(n.at(-1)).toBeGreaterThan(9);
    });

  if (['pine', 'spruce', 'fir'].includes(kind))
    it('has as much snow on it on either side of where one shape turns into the next', () => {
      /** how much of it is in snow (greens.ts), of what isn't out of sight under the tier above */
      const snowy = (g: THREE.BufferGeometry, t: 0 | 1) => {
        const all = corners(g, t);
        const { array } = g.index!;
        let [white, sum] = [0, 0];
        triangles(g, t).forEach(({ area, of }, i) => {
          const three = [0, 1, 2].map((k) => all[array[i * 3 + k]].snow!);
          if (of !== Of.Needles || Math.min(...three) > 0.95) return;
          for (let a = 0.05; a < 1; a += 0.1)
            for (let b = 0.05; a + b < 1; b += 0.1) {
              sum += area;
              white += three[0] * a + three[1] * b + three[2] * (1 - a - b) > 0.5 ? area : 0;
            }
        });
        return white / sum;
      };
      for (let i = 0; steps[i + 1] < 5; i++) expect(Math.abs(snowy(shapes[i], 1) - snowy(shapes[i + 1], 0)), `shape ${steps[i]}`).toBeLessThan(0.06);
    });
});
