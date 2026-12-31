/**
 * Arms and legs, and where they grow out of the body. Each part of a rider is a skin over rings of its own (riderParts.ts).
 * Pushed into each other they'd leave a crease all round, so here both are drawn out to one surface that runs from one into
 * the other; and an arm or a leg is a single skin that goes round its elbow or knee.
 */
import * as THREE from 'three/webgpu';
import { loft, v, type LoftOpts, type Ring } from './riderParts';

const X = new THREE.Vector3(1, 0, 0);

/** A smooth curve through rows of [t, …]: what's in one of their columns, for any t. */
export function through(rows: readonly (readonly number[])[]) {
  const last = rows.length - 1;
  const slopes = rows.map((r, i) => {
    const [a, b] = [rows[Math.max(0, i - 1)], rows[Math.min(last, i + 1)]];
    return r.map((_, j) => (b[j] - a[j]) / (b[0] - a[0]));
  });
  return (t: number, column: number) => {
    if (t <= rows[0][0]) return rows[0][column];
    if (t >= rows[last][0]) return rows[last][column];
    let i = 0;
    while (rows[i + 1][0] <= t) i++;
    const a = rows[i];
    const b = rows[i + 1];
    const wide = b[0] - a[0];
    const k = (t - a[0]) / wide;
    const k2 = k * k;
    const k3 = k2 * k;
    return a[column] * (2 * k3 - 3 * k2 + 1) + b[column] * (3 * k2 - 2 * k3) + wide * (slopes[i][column] * (k3 - 2 * k2 + k) + slopes[i + 1][column] * (k3 - k2));
  };
}

const IN_TABLE = 1024;

/** The same curve, read off a table: for what's asked a hundred thousand times for each rider. */
export function tabled(rows: readonly (readonly number[])[]) {
  const [from, to] = [rows[0][0], rows[rows.length - 1][0]];
  const wide = rows[0].length;
  let table: Float64Array | undefined;
  let last = NaN;
  let [i, part] = [0, 0];
  return (t: number, column: number) => {
    if (!table) {
      const curve = through(rows);
      table = Float64Array.from({ length: (IN_TABLE + 2) * wide }, (_, k) => curve(from + ((to - from) * Math.floor(k / wide)) / IN_TABLE, k % wide));
    }
    // most ask for one column after the other
    if (t !== last) {
      last = t;
      const at = Math.min(Math.max(0, ((t - from) / (to - from)) * IN_TABLE), IN_TABLE);
      i = Math.floor(at) * wide;
      part = at - Math.floor(at);
    }
    const a = table[i + column];
    return a + (table[i + wide + column] - a) * part;
  };
}

/** `n` steps from one number to another */
export const steps = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

/** a ring round a limb: how far along it is, how thick it is there, and how far it bulges to the back */
type Round = readonly [s: number, r: number, back?: number];

/** An arm or a leg from `a` round `b` to `c`: a place on it is 0…1 on the way to b, and 1…2 from there to c. */
export class Limb {
  private from: THREE.Vector3;
  private to: THREE.Vector3;
  private lengths: [number, number];

  /** the bend at b starts so many meters before it */
  constructor(
    readonly a: THREE.Vector3,
    readonly b: THREE.Vector3,
    readonly c: THREE.Vector3,
    private bend: number,
  ) {
    this.lengths = [a.distanceTo(b), b.distanceTo(c)];
    this.from = b.clone().lerp(a, bend / this.lengths[0]);
    this.to = b.clone().lerp(c, bend / this.lengths[1]);
  }

  /** The ring there. Its x stays level across the rider, so a calf stays at the back. */
  private ring([s, r, back = 0]: Round): Ring {
    const { a, b, c, from, to, bend } = this;
    const far = (s - 1) * this.lengths[s < 1 ? 0 : 1];
    const [at, y] = [new THREE.Vector3(), new THREE.Vector3()];
    if (Math.abs(far) < bend) {
      const k = (far / bend + 1) / 2;
      at.addScaledVector(from, (1 - k) ** 2).addScaledVector(b, 2 * k * (1 - k)).addScaledVector(to, k * k);
      y.copy(b).sub(from).multiplyScalar(1 - k).add(to.clone().sub(b).multiplyScalar(k)).normalize();
    } else {
      y.subVectors(...((s < 1 ? [b, a] : [c, b]) as [THREE.Vector3, THREE.Vector3])).normalize();
      at.copy(b).addScaledVector(y, far);
    }
    const x = X.clone().addScaledVector(y, -y.x).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return { c: at.addScaledVector(z, back), a: x.multiplyScalar(r), b: z.multiplyScalar(r) };
  }

  /** A skin over these rings. `marks` are the places that a picture on it is spaced by. */
  skin(rings: Round[], { seg = 12, ...opts }: LoftOpts = {}, marks?: number[]) {
    const g = loft(rings.map((r) => ({ ...this.ring(r), along: marks && spaced(marks, r[0]) })), { seg, ...opts });
    // the end over a is round, not flat
    if (rings[0][0] < 0) g.userData.ends += seg + 1;
    return g;
  }

  /** The rings that round it off over a, where it's `r` thick. */
  cap(r: number, back = 0): Round[] {
    return [0.1, 0.3, 0.5, 0.7, 0.87].map((k) => [(-Math.cos((k * Math.PI) / 2) * r) / this.lengths[0], Math.sin((k * Math.PI) / 2) * r, back]);
  }

  /** How far a place is out of its upper half (m): how thick that is at a place on it, and how far it bulges to the back. */
  upper(thick: (s: number) => number, back: (s: number) => number = () => 0): Shape {
    const { a, b } = this;
    const y = new THREE.Vector3().subVectors(b, a).normalize();
    const z = X.clone().addScaledVector(y, -y.x).normalize().cross(y);
    const [len] = this.lengths;
    return (p) => {
      const s = Math.max(0, (p.x - a.x) * y.x + (p.y - a.y) * y.y + (p.z - a.z) * y.z);
      const out = back(s / len);
      const i = p.x - a.x - y.x * s - z.x * out;
      const j = p.y - a.y - y.y * s - z.y * out;
      const k = p.z - a.z - y.z * s - z.z * out;
      return Math.sqrt(i * i + j * j + k * k) - thick(s / len);
    };
  }
}

/** Where t is among `marks`, if those are evenly spaced from 0 to 1. */
export function spaced(marks: number[], t: number) {
  const i = Math.min(Math.max(1, marks.findIndex((x) => x >= t)), marks.length - 1);
  return (i - 1 + (t - marks[i - 1]) / (marks[i] - marks[i - 1])) / (marks.length - 1);
}

/** How far a place is out of a shape (m), below 0 inside it. */
export type Shape = (p: THREE.Vector3) => number;

/** Two shapes that flow into each other. */
export interface Meeting {
  own: Shape;
  other: Shape;
  /** the gap where they meet is filled as far as they're about this near each other, which is nowhere more than `most` (m) */
  fill: Shape;
  most: number;
}

/** The one surface that they make. */
export function joined({ own, other, fill }: Meeting): Shape {
  return (p) => {
    const a = own(p);
    const b = other(p);
    const f = Math.max(1e-4, fill(p));
    const near = Math.max(f - Math.abs(a - b), 0);
    return Math.min(a, b) - (near * near) / (4 * f);
  };
}

/** what lies on top does so by a hair, and starts to go down under the other a little past where they meet (m) */
const ON_TOP_M = 0.001;
const LATER_M = 0.004;
/** it goes down by this much of how far past that it is, and no further than out of sight (m) */
const STEEP = 2.5;
const DEEP_M = 0.03;
/** it's on the surface if it's as close as this, and no part of the skin if it's this far from its own shape (m) */
const CLOSE_M = 2e-4;
const SKIN_M = 0.02;
/** slopes are measured between four spots, each so far from the others' middle along each axis (m) */
const NEAR_M = 0.003;
const FOUR = [v(1, -1, -1), v(-1, -1, 1), v(-1, 1, -1), v(1, 1, 1)];
const spot = v(0, 0, 0);

/** Which way is out of a shape at p. */
function outOf(shape: Shape, p: THREE.Vector3, to: THREE.Vector3) {
  to.set(0, 0, 0);
  for (const way of FOUR) to.addScaledVector(way, shape(spot.copy(p).addScaledVector(way, NEAR_M)));
  return to.normalize();
}

/**
 * Draw a skin that lies `out` m over its own shape out to where that flows into the other, the shortest way. Past where they
 * meet it goes down under the other's, unless it lies over both.
 */
export function flowInto(g: THREE.BufferGeometry, meeting: Meeting, out = 0, lies: 'under' | 'on top' | 'over both' = 'under') {
  const { own, other, fill, most } = meeting;
  const both = joined(meeting);
  const [at, normal] = [g.getAttribute('position'), g.getAttribute('normal')];
  const { ends = at.count } = g.userData as { ends?: number };
  const [p, way] = [new THREE.Vector3(), new THREE.Vector3()];
  const up = lies === 'on top' ? out + ON_TOP_M : out;
  const later = { under: 0, 'on top': LATER_M, 'over both': Infinity }[lies];
  for (let i = 0; i < at.count; i++) {
    const from = own(p.fromBufferAttribute(at, i));
    // how far past where they meet
    const past = from - other(p);
    const wide = Math.abs(past) < most ? fill(p) : most;
    // where there's nothing to flow into it lies on its own
    const alone = past <= -wide || (past >= wide && lies !== 'over both');
    if (alone) {
      const off = Math.abs(from - out);
      // it's there already, or it's the middle of one of its ends
      if (past >= 0 || off <= CLOSE_M || off >= SKIN_M) continue;
    }
    const [onto, high] = alone ? [own, out] : [both, up];
    let short = high - (alone ? from : both(p));
    outOf(onto, p, way);
    for (let k = 0; k < 6 && Math.abs(short) >= CLOSE_M; k++) {
      const by = short * 0.9;
      short = high - onto(p.addScaledVector(way, by));
      // which way is out changes with where it is
      if (Math.abs(by) > CLOSE_M * 5) outOf(onto, p, way);
    }
    // its flat ends face the way they did
    if (i < ends) normal.setXYZ(i, way.x, way.y, way.z);
    if (!alone) p.addScaledVector(way, -Math.min(DEEP_M, STEEP * Math.max(0, past - later)));
    at.setXYZ(i, p.x, p.y, p.z);
  }
  return g;
}
