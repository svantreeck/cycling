import * as THREE from 'three/webgpu';
import { PLANTED, ROSES, ROSES_VARY } from './garden';
import { Goes, Of, PICTURES, REACH } from './leafage';

type Point = THREE.Vector3;
interface Corner {
  at: Point;
  of: Of;
  goes: Goes;
  facing: Point;
  /** where its picture is there, if it has one */
  uv: [number, number];
}

/** The corners of a shape and its triangles: as the next shape is about to take over (1), or as it has only just taken over itself (0). */
function read(g: THREE.BufferGeometry, t: 0 | 1) {
  const [at, off, facing, axis] = ['position', 'off', 'facing', 'axis'].map((name) => {
    const a = g.getAttribute(name);
    return (i: number) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)];
  });
  const corners = Array.from({ length: g.getAttribute('position').count }, (_, i): Corner => {
    const code = Math.round(facing(i)[3] * 127);
    const [x, y, z] = at(i).map((v) => v * REACH);
    const [ax, ay, az] = axis(i);
    const [u, v, far] = off(i);
    return { at: new THREE.Vector3(x, y, z).add(new THREE.Vector3(ax, ay, az).multiplyScalar(far * t)), of: code % 4, goes: Math.floor(code / 4), facing: new THREE.Vector3(...facing(i)).normalize(), uv: [u * PICTURES, v * PICTURES] };
  });
  const three = Array.from({ length: g.index!.count / 3 }, (_, i) => [0, 1, 2].map((k) => g.index!.getX(i * 3 + k)));
  return { corners, three };
}
type Shape = ReturnType<typeof read>;

/** The pieces it's made of: what hangs together by its corners, in the order they were made. */
function pieces({ corners, three }: Shape) {
  const first = corners.map((_, i) => i);
  const root = (i: number): number => (first[i] === i ? i : (first[i] = root(first[i])));
  for (const [a, b, c] of three) for (const k of [b, c]) {
    const [x, y] = [root(a), root(k)];
    first[Math.max(x, y)] = Math.min(x, y);
  }
  const all = new Map<number, Corner[]>();
  const used = new Set(three.flat());
  corners.forEach((c, i) => used.has(i) && all.set(root(i), [...(all.get(root(i)) ?? []), c]));
  return [...all.values()];
}
const middle = (all: Corner[]) => all.reduce((sum, { at }) => sum.add(at), new THREE.Vector3()).divideScalar(all.length);
const reach = (all: Corner[], from: Point) => Math.max(...all.map(({ at }) => at.distanceTo(from)));

/** what's smaller than this has gone (m, for a plant 1 m tall): which way a corner goes is kept in steps, so it ends up this far off at most */
const GONE = 5e-3;

const KINDS = ['hedge', 'roseHedge', 'tea', 'bush', 'hydrangea', 'ball', 'cone'] as const;
describe.each(KINDS)('%s', (kind) => {
  const { as: { steps }, looks: [look] } = PLANTED[kind];
  const shapes = steps.map((level, i) => look(level, steps[i + 1] ?? level).shape());
  const [now, then] = ([0, 1] as const).map((t) => shapes.map((g) => read(g, t)));
  const flowering = ['roseHedge', 'bush', 'hydrangea'].includes(kind);

  it('has nothing on it that turns toward you, or you would see it twist as you ride past', () => {
    for (const { corners } of now) for (const { goes } of corners) expect([Goes.Inside, Goes.Leaf]).toContain(goes);
  });

  it('has leaves that keep their place and their size in every shape, or have gone by the time the next one takes over', () => {
    /** each leaf from its stalk to its tip */
    const leaves = (shape: Shape) => pieces(shape).filter(([{ goes, of }]) => goes === Goes.Leaf && (of === Of.Leaves || kind === 'tea')).map(([stalk, tip]) => ({ from: stalk.at, to: tip.at }));
    for (let i = 0; i + 1 < shapes.length; i++) {
      const left = leaves(then[i]).filter(({ from, to }) => from.distanceTo(to) > GONE);
      const next = leaves(now[i + 1]);
      expect(left.length, `shape ${steps[i + 1]}`).toBe(next.length);
      left.forEach(({ from, to }, k) => {
        expect(from.distanceTo(next[k].from), `stalk ${k} of shape ${steps[i]}`).toBeLessThan(2e-3);
        expect(to.distanceTo(next[k].to), `tip ${k} of shape ${steps[i]}`).toBeLessThan(5e-3);
      });
    }
    expect(leaves(now[0]).length).toBeGreaterThan(100);
  });

  if (flowering)
    it('has each of its flowers in the same place from near and far, as large', () => {
      const parts = (shape: Shape) => pieces(shape).filter(([{ of }]) => of === Of.Second);
      // in this shape each is in one piece
      const flowers = parts(now[1]).map((all) => ({ mid: middle(all), r: reach(all, middle(all)) }));
      expect(flowers.length).toBeGreaterThan(30);
      // the last one has only some of them left, so far off that you couldn't tell
      now.slice(0, -1).forEach((shape, i) => {
        const all = parts(shape);
        const each = all.length / flowers.length;
        expect(Number.isInteger(each), `shape ${steps[i]}`).toBe(true);
        flowers.forEach(({ mid, r }, k) => {
          const size = reach(all.slice(k * each, (k + 1) * each).flat(), mid) / r;
          expect(size, `flower ${k} in shape ${steps[i]}`).toBeGreaterThan(0.75);
          expect(size, `flower ${k} in shape ${steps[i]}`).toBeLessThan(1.5);
        });
      });
    });

  /** the triangles of what it all grows on */
  const body = ({ corners, three }: Shape) => three.map((all) => all.map((i) => corners[i])).filter(([{ goes, of }]) => goes === Goes.Inside && (of === Of.Leaves || kind === 'tea'));

  it('has no holes, in any of its shapes or its shadows', () => {
    const from = new THREE.Vector3(0, 0.35, 0);
    const spot = new THREE.Vector3();
    const all = [...now, ...(['shade', 'far shade'] as const).map((level) => read(look(level).shape(), 0))];
    all.forEach((shape, i) => {
      const sides = body(shape);
      for (let k = 0; k < 240; k++) {
        const y = 1 - (1.2 * (k + 0.5)) / 240;
        const turn = k * 2.39996;
        const ray = new THREE.Ray(from, new THREE.Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y)));
        // from inside you'd see the back of a side that's the right way round
        expect(sides.some(([a, b, c]) => ray.intersectTriangle(c.at, b.at, a.at, true, spot)), `shape ${i}, that way: ${ray.direction.toArray().map((v) => v.toFixed(2))}`).toBe(true);
      }
    });
  });

  it('comes down to where it stands, and none of its leaves lies on the grass next to it', () => {
    // the last shape is so far off that you couldn't tell
    now.slice(0, -1).forEach((shape, i) => {
      const low = (all: Corner[]) => Math.min(...all.map(({ at }) => at.y));
      expect(low(body(shape).flat()), `shape ${steps[i]}`).toBeLessThan(kind === 'ball' || steps[i] > 2 ? 0.04 : 0);
      // those round the lowest heads of a hydrangea go down into it
      const leaves = shape.corners.filter(({ goes, of }) => goes === Goes.Leaf && of === Of.Leaves);
      if (leaves.length && kind !== 'hydrangea') expect(low(leaves), `leaves of shape ${steps[i]}`).toBeGreaterThan(0);
    });
  });

  // how far it is from the middle of a length to where it meets the next one, for how tall it is
  const meets = { hedge: 0.9 / 1.42, roseHedge: 0.9 / 1.42, tea: 1.25 / 1.1 }[kind as string];
  if (meets)
    it('goes straight on into the next length of it, or a row of them would look like beads on a string', () => {
      const spot = new THREE.Vector3();
      for (const shape of now) {
        const sides = body(shape);
        /** how wide it is so far along it, on the whole: it goes in and out a little everywhere */
        const wide = (along: number[]) => {
          const all = along.flatMap((z) => [0.2, 0.35, 0.5, 0.65, 0.8].flatMap((y) => [-1, 1].map((x) => {
            const ray = new THREE.Ray(new THREE.Vector3(0, y, z), new THREE.Vector3(x, 0, 0));
            return Math.max(...sides.map(([a, b, c]) => (ray.intersectTriangle(c.at, b.at, a.at, true, spot) ? Math.abs(spot.x) : 0)));
          })));
          return all.reduce((sum, v) => sum + v, 0) / all.length;
        };
        expect(wide([-meets, meets]) / wide([-0.3, -0.15, 0.15, 0.3])).toBeGreaterThan(0.975);
      }
    });

  it('has its painted leaves about as large and as long all over it', () => {
    // what's clipped to a point has smaller leaves
    const fine = kind === 'cone' ? 2 : 1;
    const [MOST, LEAST] = [3.3, 0.6];
    // from further off you couldn't tell
    for (const shape of now.filter((_, i) => steps[i] < 3)) {
      let [all, smeared] = [0, 0];
      for (const [a, b, c] of body(shape)) {
        const [e, f] = [b.at.clone().sub(a.at), c.at.clone().sub(a.at)];
        const area = e.clone().cross(f).length();
        if (area < 1e-6 || (a.at.y + b.at.y + c.at.y) / 3 < 0.15) continue;
        // how much of the picture there is for a meter along it and across: the most and the least
        const x = e.clone().normalize();
        const y = f.clone().addScaledVector(x, -f.dot(x)).normalize();
        const [du1, dv1, du2, dv2] = [b.uv[0] - a.uv[0], b.uv[1] - a.uv[1], c.uv[0] - a.uv[0], c.uv[1] - a.uv[1]];
        const [l, m, n] = [e.length(), f.dot(x), f.dot(y)];
        const [ux, vx] = [du1 / l, dv1 / l];
        const [uy, vy] = [(du2 - ux * m) / n, (dv2 - vx * m) / n];
        const [sum, det] = [ux * ux + vx * vx + uy * uy + vy * vy, Math.abs(ux * vy - uy * vx)];
        const most = Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2);
        all += area;
        if (most > MOST * fine || det / most < LEAST * fine) smeared += area;
      }
      expect(smeared / all).toBeLessThan(0.06);
    }
  });
});

it('grows the young shoots of tea on top, and is of their color there from near and far', () => {
  const { as: { steps }, looks: [look] } = PLANTED.tea;
  for (const [i, level] of steps.entries()) {
    const { corners } = read(look(level, steps[i + 1] ?? level).shape(), 0);
    for (const { at, of, goes, facing } of corners) {
      if (goes === Goes.Inside && Math.abs(facing.y - 0.5) > 0.1) expect(of).toBe(facing.y > 0.5 ? Of.Second : Of.Leaves);
      if (goes === Goes.Leaf && of === Of.Second) expect(at.y).toBeGreaterThan(0.6);
    }
    if (level < 4) expect(corners.filter(({ goes, of }) => goes === Goes.Leaf && of === Of.Second).length).toBeGreaterThan(400);
  }
});

describe('roses in a hedge', () => {
  /** where each rose is, on each of the looks */
  const roses = PLANTED.roseHedge.looks.map((look) => pieces(read(look(1, 2).shape(), 0)).filter(([{ of }]) => of === Of.Second).map(middle));

  it('are as many as they should be, and never in the same places on two lengths of it', () => {
    expect(roses.map((some) => some.length)).toEqual(ROSES.flatMap((n) => Array<number>(ROSES_VARY).fill(n)));
    const places = roses.map((some) => some.map(({ x, y, z }) => `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`));
    places.forEach((some, i) => places.slice(0, i).forEach((others) => expect(some.filter((at) => others.includes(at)).length).toBeLessThan(3)));
  });

  it('lie as luck has it, some close together and others alone, instead of evenly all over it', () => {
    for (const some of roses.filter((all) => all.length > 20)) {
      const nearest = some.map((a) => Math.min(...some.filter((b) => b !== a).map((b) => a.distanceTo(b)))).sort((a, b) => a - b);
      expect(nearest[Math.floor(some.length * 0.9)] / nearest[Math.floor(some.length * 0.1)]).toBeGreaterThan(1.5);
    }
  });

  it('grow on its sides more than on top, where they would lie in one stripe', () => {
    const all = roses.flat();
    expect(all.filter(({ y }) => y > 0.93).length / all.length).toBeLessThan(0.3);
  });
});
