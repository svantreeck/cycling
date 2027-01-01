import * as THREE from 'three/webgpu';
import { LOOKS, WILD, type Habit, type Level, type Look } from './crowns';
import { ballOf } from './forest';
import { PLANTED } from './garden';
import { DEEP, FULL, Goes, Of, RAISED, REACH, ROLLS, SINK, STIFF, TONES } from './leafage';
import { canopy, TREE_KINDS, type TreeSpec } from './trees';

/** the corners of a shape: what each is part of, where it is now (0) or once the next shape takes over (1), how far from there it's drawn, as you see it: across, up, and toward you; how easily snow lies there, and its color */
function corners(g: THREE.BufferGeometry, t: 0 | 1) {
  const [at, off, facing, axis] = ['position', 'off', 'facing', 'axis'].map((name) => {
    const { array, count } = g.getAttribute(name);
    const most = array instanceof Int16Array ? 32_767 : 127;
    return Array.from({ length: count }, (_, i) => Array.from(array.slice(i * 4, i * 4 + 4), (v) => v / most));
  });
  const shade = g.getAttribute('shade').array;
  return at.map((p, i) => {
    const code = Math.round(facing[i][3] * 127) % STIFF;
    const [of, goes] = [code % 4, Math.floor(code / 4)];
    const [stays, sheet, raised] = [STAY.includes(goes), goes === Goes.Sheet, RAISE.includes(goes)];
    // a dome keeps still
    const moved = goes === Goes.Dome ? 0 : t;
    const sinks = stays || sheet ? 0 : Math.floor(Math.round(axis[i][3] * 127 + 127) / ROLLS) * SINK;
    const spot = [0, 1, 2].map((k) => p[k] * REACH + moved * (stays ? axis[i][k] * off[i][2] : -facing[i][k] * sinks));
    const [a, b, c, d] = off[i];
    const stands = Math.round(p[3] * 32_767);
    const up = Math.floor(stands / TONES);
    const o = stays ? [0, 0, 0] : sheet ? [a + d * t, b, c] : [...(moved ? [c, d] : [a, b]), moved ? 0 : up * RAISED];
    const light = raised && !moved ? (stands - up * TONES) / FULL : 1;
    const color = [0, 1, 2].map((k) => (shade[i * 4 + k] / shade[i * 4 + 3]) ** 2 * light);
    return { of, goes, spot, o, facing: facing[i], axis: axis[i], snow: stays ? axis[i][3] + d * t : sheet ? axis[i][3] * DEEP : null, color };
  });
}
/** those that stay where they are, and those that stand out of a tuft */
const STAY: Goes[] = [Goes.Nowhere, Goes.Leaf, Goes.Inside];
const RAISE: Goes[] = [Goes.Dome, Goes.Flattens, Goes.Folds];
type Corner = ReturnType<typeof corners>[0];
const isTuft = ({ goes }: Corner) => !STAY.includes(goes) && goes !== Goes.Sheet;

/** where a corner is in the plant: what stands out of a tuft is so far aside, up and out from the middle of it */
function inPlant({ goes, spot, o, facing, axis }: Corner) {
  if (!RAISE.includes(goes)) return V(spot);
  const n = V(facing).normalize();
  const aside = V(axis).cross(n).normalize();
  return V(spot).addScaledVector(aside, o[0]).addScaledVector(n.clone().cross(aside), o[1]).addScaledVector(n, o[2]);
}

/** its tufts: where each is, what it's part of, and how far it reaches to either side, up and down */
function tufts(g: THREE.BufferGeometry, t: 0 | 1) {
  const all = new Map<string, { spot: number[]; of: Of; box: number[] }>();
  corners(g, t).forEach((c, i) => {
    // the leaves that fold down into it have their own places there
    if (!isTuft(c) || c.goes === Goes.Folds) return;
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
      if (goes !== Goes.Sheet) return STAY.includes(goes) ? V(spot) : V(o);
      const up = V(axis).normalize();
      const right = up.clone().cross(from).normalize();
      return V(spot).addScaledVector(right, o[0]).addScaledVector(up, o[1]).addScaledVector(right.clone().cross(up), o[2]);
    });
    const area = b.sub(a).cross(c.sub(a));
    const [{ goes, of }] = three;
    const toward = STAY.includes(goes) ? three.reduce((n, { facing }) => n.add(V(facing)), new THREE.Vector3()).normalize() : goes === Goes.Sheet ? from : new THREE.Vector3(0, 0, 1);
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
    // only a few are ever so near that they have leaves of their own, and one in flower has the most of all
    const most: Record<Level, number> = wild ? { 0: 29_500, 1: 11_500, 2: 1500, 3: 640, 4: 210, 5: 90, 6: 20, 7: 4 } : { 0: kind === 'cherry' ? 39_000 : 26_500, 1: 10_800, 2: 2000, 3: 950, 4: 340, 5: 0, 6: 70, 7: 0 };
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
        // leaves of their own grow this way and that: you see some of them from below
        const own = all.filter(({ goes }) => goes === Goes.Leaf || (goes === Goes.Folds && !t));
        // leaves that have gone are only a few square millimeters, and lie any way
        const wrong = (some: typeof all) => some.reduce((n, { area, front }) => n + (front < -area * 0.05 ? area : 0), 0) / Math.max(1e-2, some.reduce((n, { area }) => n + area, 0));
        // the hem of a pine's bough may curl under, and a palm's leaflets hang either way
        expect(wrong(all.filter((x) => !own.includes(x))), `shape ${steps[i]}, ${t}`).toBeLessThan(0.02);
        expect(wrong(own), `leaves of shape ${steps[i]}, ${t}`).toBeLessThan(0.2);
      }
  });

  it('turns into the next shape on the way there: each tuft of that is one of its own, and the others have gone', () => {
    for (let i = 0; steps[i + 1] < (wild ? 6 : 7); i++) {
      const [mine, next] = [tufts(shapes[i], 1), tufts(shapes[i + 1], 0)].map((all) => all.filter((x) => wide(x) > 0.004));
      const left = new Set(mine);
      for (const t of next) {
        const same = mine.find((m) => left.has(m) && m.of === t.of && t.spot.every((v, k) => Math.abs(v - m.spot[k]) < 0.01) && t.box.every((v, k) => Math.abs(v - m.box[k]) < 0.006 + Math.abs(v) * 0.1));
        if (same) left.delete(same);
      }
      expect(left.size / Math.max(1, mine.length), `shape ${steps[i]}`).toBeLessThan(0.1);
      // there's what's dark inside, too
      expect(next.length - mine.length, `shape ${steps[i + 1]}`).toBeLessThanOrEqual(next.length * 0.15);
    }
  });

  const grown = shapes.findIndex((g) => corners(g, 0).some(({ goes }) => goes === Goes.Folds));
  if (grown === 1)
    it('has leaves that have all found their place in the next shape by the time it takes over, in the same color, or have gone', () => {
      const [mine, then] = [corners(shapes[0], 1), corners(shapes[1], 0).filter(({ goes }) => goes === Goes.Folds)];
      const places = then.map((c) => ({ at: inPlant(c), color: c.color }));
      const { array } = shapes[0].index!;
      const same = (a: number[], b: number[]) => a.every((v, k) => Math.abs(v - b[k]) < 0.02 + b[k] * 0.06);
      let [gone, found] = [0, 0];
      for (let i = 0; i < array.length; i += 3) {
        const three = [0, 1, 2].map((k) => mine[array[i + k]]);
        if (three[0].goes !== Goes.Leaf) continue;
        const at = three.map(({ spot }) => V(spot));
        if (at[0].distanceTo(at[1]) < 1e-3 && at[0].distanceTo(at[2]) < 1e-3) gone++;
        // two of its corners may have met
        else if (i % 7 === 0) {
          for (const [k, p] of at.entries()) expect(places.some((to) => to.at.distanceTo(p) < 2e-3 && same(three[k].color, to.color)), `corner ${k} of triangle ${i / 3}`).toBe(true);
          found++;
        }
      }
      expect(gone).toBeGreaterThan(found);
      expect(found).toBeGreaterThan(200);
    });
  if (grown >= 0)
    it('has leaves that fold down into the tufts of the shape after that, side by side, and fill them', () => {
      const all = corners(shapes[grown], 1);
      const { array } = shapes[grown].index!;
      const size = new Map<string, [dome: number, leaves: number]>();
      for (let i = 0; i < array.length; i += 3) {
        const three = [0, 1, 2].map((k) => all[array[i + k]]);
        const { goes, spot, axis } = three[0];
        if (!RAISE.includes(goes)) continue;
        const [a, b, c] = three.map(({ o }) => V(o));
        expect(Math.abs(a.z) + Math.abs(b.z) + Math.abs(c.z)).toBe(0);
        const key = [...spot, axis[0]].map((v) => v.toFixed(4)).join();
        const has = size.get(key) ?? [0, 0];
        size.set(key, has);
        has[goes === Goes.Folds ? 1 : 0] += b.sub(a).cross(c.sub(a)).z;
      }
      expect(size.size).toBeGreaterThan(100);
      for (const [dome, leaves] of size.values()) {
        // those that aren't in there have gone by then, with their leaves
        if (dome < 1e-9) expect(leaves).toBeCloseTo(0, 6);
        else expect(leaves / dome).toBeCloseTo(1, 1);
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

  if (kind === 'fruit')
    it('has all its fruit from near and far, or it would seem to ripen as you come near', () => {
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

/** how far apart the darkest and the lightest tenth of a shape's tufts are painted, for how light it is on the whole */
function spreadOf(g: THREE.BufferGeometry) {
  const [shade, facing] = [g.getAttribute('shade'), g.getAttribute('facing')];
  const all = Array.from({ length: shade.count }, (_, i) => i)
    .filter((i) => [Goes.Dome, Goes.Even].includes(Math.floor((Math.round(facing.getW(i) * 127) % STIFF) / 4)))
    .map((i) => ((shade.getX(i) + shade.getY(i) + shade.getZ(i)) / 3 / shade.getW(i)) ** 2)
    .sort((a, b) => a - b);
  return (all[Math.floor(all.length * 0.9)] - all[Math.floor(all.length * 0.1)]) / all[Math.floor(all.length / 2)];
}

describe.each([['broadleaf', LOOKS.broadleaf[0]], ['birch', LOOKS.birch[0]], ['round', PLANTED.round.looks[0]], ['cherry', PLANTED.cherry.looks[0]]] as [string, Look][])('a %s', (kind, look) => {
  it('is hardly more uneven from afar than up close: its dark and light parts would fade as you ride toward it', () => {
    for (const [level, next] of [[2, 3], [3, 4], [4, kind in LOOKS ? 5 : 6]] as [Level, Level][]) expect(spreadOf(look(level, next).shape())).toBeLessThan(0.5);
  });
});

describe('the slim top of a poplar', () => {
  it('has no tufts much wider than it is, which would swing out of it as they turn to you', () => {
    for (const level of [1, 2, 3] as Level[]) {
      const top = tufts(PLANTED.poplar.looks[0](level).shape(), level === 1 ? 1 : 0).filter(({ spot }) => spot[1] > 0.93);
      const widest = Math.max(...top.map(({ box: [x0, x1] }) => x1 - x0));
      expect(top.length, `shape ${level}`).toBeGreaterThan(6);
      expect(widest, `shape ${level}`).toBeLessThan(0.075);
    }
  });
});
