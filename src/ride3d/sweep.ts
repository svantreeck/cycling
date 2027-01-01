/** Shapes that follow a line: the railway's track and viaducts, the river's bridges. */
import * as THREE from 'three/webgpu';
import { inScene, Tally } from './book';
import { coveringFor, lit, SPAN_M, type Covering, type Facing } from './coverings';
import { hung, type Built, type Col } from './kit';
import { flat, packed, slimmed } from './slim';

/** a point that knows where it is by the line: how far along it, how far right, and how high over it */
export class Place extends THREE.Vector3 {
  constructor(readonly s: number, readonly l: number, readonly up: number, x: number, y: number, z: number) {
    super(x, y, z);
  }

  /** three.js makes a copy with x, y and z alone, which would put them in the wrong places here */
  override clone() {
    return new Place(this.s, this.l, this.up, this.x, this.y, this.z) as this;
  }
}

/** where it is at a distance along it, and which way it goes there; `tilt` is how much higher it is for each meter to the right */
export interface OnLine {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  tilt?: number;
}
export interface Line {
  at: (s: number) => OnLine;
}

interface Faces {
  pos: number[];
  col: number[];
  uv: number[];
  /** which corners each triangle has */
  of: number[];
}
const none = (): Faces => ({ pos: [], col: [], uv: [], of: [] });

/**
 * Colored four-sided faces laid along a line (a railway, a river or the road): every corner is a distance along it, how far right, and a
 * height. Faces between its own points can be covered with stone, brick and so on, which runs on along the line.
 */
export class Sweep {
  private plain = none();
  private covered = new Map<Covering, Faces>();
  private c = new THREE.Color();
  private tally = new Tally();

  constructor(private line: Line) {}

  /** from now on along another line */
  follow(line: Line) {
    this.line = line;
  }

  point(s: number, l: number, y: number): Place {
    const p = this.line.at(s);
    return new Place(s, l, y - p.y, p.x - p.dz * l, y + l * (p.tilt ?? 0), p.z + p.dx * l);
  }

  face(a: Place, b: Place, c: Place, d: Place, color: Col | Facing): void;
  face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: Col): void;
  face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: Col | Facing) {
    if (!this.tally.skip()) this.put(a, b, c, d, color);
  }
  /** A face with shade painted on it: how light it is at each of its corners, 1 being its own color. Where those are is only asked if the book doesn't have them. */
  shaded(corners: () => [a: Place, b: Place, c: Place, d: Place], color: Col | Facing, light: [number, number, number, number]) {
    if (!this.tally.skip()) this.put(...corners(), color, light);
  }
  private put(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: Col | Facing, light = [1, 1, 1, 1]) {
    const of = typeof color === 'object' && 'of' in color ? color.of : null;
    let to = this.plain;
    if (of) {
      to = this.covered.get(of) ?? none();
      this.covered.set(of, to);
    }
    this.c.set(of ? lit(color as Facing) : (color as Col));
    const flat = of && layOut([a, b, c, d] as Place[], color as Facing);
    const n = to.pos.length / 3;
    to.of.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    for (const [i, v] of [a, b, c, d].entries()) {
      to.pos.push(v.x, v.y, v.z);
      to.col.push(this.c.r * light[i], this.c.g * light[i], this.c.b * light[i]);
      if (flat) to.uv.push(...flat(v as Place));
    }
  }

  /** the outline `[right, up from the line][]` carried from s0 to s1; `colors` has one for each of its sides */
  carry(s0: number, s1: number, outline: [number, number][], colors: (Col | Facing)[], step = 4) {
    if (this.tally.skip()) return;
    const n = Math.max(1, Math.round((s1 - s0) / step));
    for (let i = 0; i < n; i++) {
      const [a, b] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
      const [ya, yb] = [this.line.at(a).y, this.line.at(b).y];
      for (let k = 0; k + 1 < outline.length; k++) {
        const [[l0, u0], [l1, u1]] = [outline[k], outline[k + 1]];
        this.put(this.point(a, l0, ya + u0), this.point(b, l0, yb + u0), this.point(a, l1, ya + u1), this.point(b, l1, yb + u1), colors[k % colors.length]);
      }
    }
  }

  /** a square beam between two points, `w` thick */
  beam(a: THREE.Vector3, b: THREE.Vector3, w: number, color: Col) {
    if (this.tally.skip()) return;
    const along = new THREE.Vector3().subVectors(b, a).normalize();
    const side = Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(along, side).normalize().multiplyScalar(w / 2);
    const v = new THREE.Vector3().crossVectors(along, u).normalize().multiplyScalar(w / 2);
    const at = (p: THREE.Vector3, i: number, j: number) => p.clone().addScaledVector(u, i).addScaledVector(v, j);
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
    for (let k = 0; k < 4; k++) this.put(at(a, ...ring[k]), at(b, ...ring[k]), at(a, ...ring[k + 1]), at(b, ...ring[k + 1]), color);
  }

  /** One mesh, with what's covered hung from it. */
  build(mat: THREE.Material): THREE.Mesh | null {
    return hung(
      this.tally.ready(() => this.shapes(mat)).map(({ of, g }) => {
        const m = new THREE.Mesh(g, clothed(mat, of));
        m.userData.swept = true;
        return m;
      }),
    );
  }

  private shapes(mat: THREE.Material): Built[] {
    const all: [Covering | null, Faces][] = [...(this.plain.pos.length ? [[null, this.plain] as [null, Faces]] : []), ...this.covered];
    return all.map(([of, faces]) => {
      const m = clothed(mat, of);
      const g = shape(faces, m);
      // that's how the scene wants it, and the book too
      return { of, g: inScene() ? slimmed(g, m, true) : g };
    });
  }
}
/** the faces are wound either way round */
const clothed = (mat: THREE.Material, of: Covering | null) => (of ? coveringFor(mat, of, THREE.DoubleSide) : mat);

function shape({ pos, col, uv, of }: Faces, mat: THREE.Material) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', flat(mat) ? new THREE.BufferAttribute(packed(col), 4, true) : new THREE.Float32BufferAttribute(col, 3));
  if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(of);
  if (!flat(mat)) {
    // each triangle looks its own way
    g = g.toNonIndexed();
    g.computeVertexNormals();
  }
  return g;
}

/** Where a face's points are on its picture, in the line's own measures: the face is seen from the side it looks to most. */
function layOut([a, b, c, d]: Place[], { across, sloping }: Facing) {
  // a triangle has two of its corners in one place
  const [p, q] = c.distanceToSquared(a) > 1e-6 ? [b, c] : [b, d];
  const [ps, pl, py] = [p.s - a.s, p.l - a.l, p.y - a.y];
  const [qs, ql, qy] = [q.s - a.s, q.l - a.l, q.y - a.y];
  const [along, right, up] = [Math.abs(pl * qy - py * ql), Math.abs(py * qs - ps * qy), Math.abs(ps * ql - pl * qs)];
  if (up > along && up > right) return across ? (v: Place) => [v.l / SPAN_M, v.s / SPAN_M] : (v: Place) => [v.s / SPAN_M, v.l / SPAN_M];
  const high = (v: Place) => (sloping ? v.up : v.y) / SPAN_M;
  return along > right ? (v: Place) => [v.l / SPAN_M, high(v)] : (v: Place) => [v.s / SPAN_M, high(v)];
}
