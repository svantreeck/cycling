import * as THREE from 'three/webgpu';
import { flowInto, joined, Limb, spaced, steps, tabled, through, type Shape } from './limbs';
import { loft, v } from './riderParts';

const each = (g: THREE.BufferGeometry, name = 'position') => {
  const a = g.getAttribute(name);
  return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i));
};

it('runs a smooth curve through the rows it is given', () => {
  const rows = [[0, 1, 5], [1, 3, 5], [3, 2, 5], [4, 2, 5]];
  const at = through(rows);
  for (const r of rows) for (const column of [1, 2]) expect(at(r[0], column)).toBeCloseTo(r[column], 9);
  expect(at(-1, 1)).toBe(1);
  expect(at(9, 1)).toBe(2);
  // no kink on the way
  const slope = (t: number) => (at(t + 1e-4, 1) - at(t - 1e-4, 1)) / 2e-4;
  for (const t of [1, 3]) expect(slope(t - 1e-3)).toBeCloseTo(slope(t + 1e-3), 1);
});

it('reads the same curve off a table, to a hair', () => {
  const rows = [[-0.2, 0.01, 7], [-0.19, 0.05, 7], [0.4, 0.13, 6], [1.05, 0.05, 0]];
  const [exact, quick] = [through(rows), tabled(rows)];
  for (let t = -0.4; t < 1.2; t += 0.0137) for (const column of [1, 2]) expect(Math.abs(quick(t, column) - exact(t, column))).toBeLessThan(1e-3);
});

it('says where a place is among marks that a picture is spaced by', () => {
  expect([0, 1, 1.5, 3, 5].map((t) => spaced([1, 2, 5], t))).toEqual([-0.5, 0, 0.25, 0.5 + 1 / 6, 1]);
});

it('goes round an elbow in one skin, without a fold', () => {
  const limb = new Limb(v(0, 1, 0), v(0.02, 0.7, 0), v(0.03, 0.6, 0.3), 0.06);
  const r = 0.04;
  const g = limb.skin(steps(0, 2, 40).map((s) => [s, r] as const), { seg: 16 });
  const [a, b, c] = [limb.a, limb.b, limb.c];
  const toLine = (p: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) => new THREE.Line3(from, to).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p);
  for (const p of each(g)) {
    const away = Math.min(toLine(p, a, b), toLine(p, b, c));
    // it cuts the corner a little
    expect(away).toBeLessThan(r + 0.02);
  }
  // every ring lies past the one before it, all the way round
  const at = each(g);
  for (let j = 0; j + 1 < 41; j++)
    for (let i = 0; i <= 16; i++) {
      const [p, q] = [at[j * 17 + i], at[(j + 1) * 17 + i]];
      const way = at[(j + 1) * 17].clone().add(at[(j + 1) * 17 + 8]).sub(at[j * 17]).sub(at[j * 17 + 8]);
      expect(q.sub(p).dot(way)).toBeGreaterThan(0);
    }
});

describe('where an arm grows out of a body', () => {
  // upright, 10 cm thick, and an arm half as thick that leaves it at the side
  const body: Shape = (p) => Math.hypot(p.x, p.z) - 0.1;
  const limb = new Limb(v(0.08, 0, 0), v(0.4, -0.2, 0), v(0.6, -0.2, 0), 0.05);
  const arm = limb.upper(() => 0.05);
  const [fill, most] = [() => 0.06, 0.06];
  const bodySkin = (out = 0) => loft(steps(-0.2, 0.2, 80).map((y) => ({ c: v(0, y, 0), a: v(0.1 + out, 0, 0), b: v(0, 0, 0.1 + out) })), { seg: 120 });
  const armSkin = () => limb.skin([...limb.cap(0.05), ...steps(0, 0.8, 70).map((s) => [s, 0.05] as const)], { seg: 64 });
  /** corners that aren't inside the other */
  const seen = (g: THREE.BufferGeometry, other: Shape) => {
    const facing = each(g, 'normal');
    return each(g).map((p, i) => ({ p, n: facing[i] })).filter(({ p }) => other(p) > 0.001);
  };
  /** how far apart the ways are that the two face where they meet, at most (degrees) */
  const edge = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => {
    let [most, met] = [0, 0];
    const others = seen(b, body);
    for (const one of seen(a, arm).filter(({ p }) => arm(p) < 0.03)) {
      const { p, n } = others.reduce((x, y) => (y.p.distanceToSquared(one.p) < x.p.distanceToSquared(one.p) ? y : x));
      if (p.distanceTo(one.p) > 0.006) continue;
      met++;
      most = Math.max(most, THREE.MathUtils.radToDeg(n.angleTo(one.n)));
    }
    return { most, met };
  };

  it('fills the gap, so that one runs into the other without an edge', () => {
    const before = edge(bodySkin(), armSkin());
    expect(before.met).toBeGreaterThan(10);
    expect(before.most).toBeGreaterThan(60);
    const [b, a] = [flowInto(bodySkin(), { own: body, other: arm, fill, most }), flowInto(armSkin(), { own: arm, other: body, fill, most }, 0, 'on top')];
    const after = edge(b, a);
    expect(after.met).toBeGreaterThan(10);
    expect(after.most).toBeLessThan(25);
    // out where neither was
    expect(Math.max(...each(b).map((p) => Math.min(body(p), arm(p))))).toBeGreaterThan(0.01);
  });

  it('leaves alone what is further off', () => {
    const [was, is] = [each(bodySkin()), each(flowInto(bodySkin(), { own: body, other: arm, fill, most }))];
    let still = 0;
    was.forEach((p, i) => {
      if (arm(p) < 0.06) return;
      still++;
      expect(is[i].distanceTo(p)).toBe(0);
    });
    expect(still).toBeGreaterThan(500);
  });

  it('leaves the flat ends of a skin flat, and lit as such', () => {
    const [was, is] = [bodySkin(), flowInto(bodySkin(), { own: body, other: arm, fill, most })];
    // the two ends come last: their middle, and round that
    const n = 1 + 120;
    const from = is.getAttribute('position').count - 2 * n;
    const [at, facing] = [each(is), each(is, 'normal')];
    for (const [end, y] of [[from, -0.2], [from + n, 0.2]] as const) {
      expect(at[end].distanceTo(v(0, y, 0))).toBeLessThan(1e-6);
      for (let i = end; i < end + n; i++) expect(facing[i].distanceTo(v(0, Math.sign(y), 0))).toBeLessThan(1e-6);
    }
    // an arm's round end isn't one
    const [round, own] = [flowInto(armSkin(), { own: arm, other: () => 1, fill, most }), new THREE.Vector3()];
    const cap = each(round, 'normal').slice(-2 * 65, -65);
    for (const p of cap) expect(p.dot(own.subVectors(limb.a, limb.b).normalize())).toBeGreaterThan(0.95);
    expect(was.getAttribute('position').count).toBe(is.getAttribute('position').count);
  });

  it('has a collar lie over both, and the skin beneath go down out of sight', () => {
    const both = joined({ own: body, other: arm, fill, most });
    const over = flowInto(bodySkin(0.005), { own: body, other: arm, fill, most }, 0.005, 'over both');
    const collar = each(over).filter((p) => Math.abs(p.y) < 0.19);
    for (const p of collar) expect(Math.abs(both(p) - 0.005)).toBeLessThan(0.002);
    const [first, last] = [each(bodySkin()), each(flowInto(bodySkin(), { own: body, other: arm, fill, most }))];
    const inArm = last.filter((_, i) => arm(first[i]) < -0.02);
    expect(inArm.length).toBeGreaterThan(100);
    for (const p of inArm) expect(both(p)).toBeLessThan(-0.015);
  });
});
