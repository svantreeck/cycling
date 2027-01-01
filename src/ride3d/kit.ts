/** What the landmarks and the railway are built from: unit shapes, and a kit that merges colored parts into one mesh. */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inScene, Tally } from './book';
import { coveringFor, lit, SPAN_M, type Covering } from './coverings';
import { endsOf, largestFirst, sizeOf, type Ends } from './farParts';
import type { Fire, Flame } from './fire';
import { FIRE, type Lamp, type Light } from './lights';
import { flat, packedColor, slimmed } from './slim';
import type { Plume, Puffs } from './smoke';
import { SNOW, snowOn } from './snowCap';
import { asNumber, type TreeSpec } from './trees';

export type Col = THREE.ColorRepresentation;
/** one color, or one for each triangle, by where its middle is on the shape before it's placed */
export type Paint = Col | ((x: number, y: number, z: number) => Col);

/** a color made darker (below 1) or lighter */
export const shade = (c: Col, by: number) => new THREE.Color(c).multiplyScalar(by);

export interface Xf {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** seeded random so every load builds the same world */
export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const pick = <T>(rand: () => number, xs: T[]) => xs[Math.floor(rand() * xs.length) % xs.length];
/** Leave out the next `n`, so that what comes after stays as it was. */
export function skip(rand: () => number, n: number) {
  for (let i = 0; i < n; i++) rand();
}

// unit shapes: each 1 m across, sitting on y = 0 unless noted
export const BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
/** a BOX round its own middle, for what's tilted */
export const SLAB = new THREE.BoxGeometry(1, 1, 1);
/** a gable roof: ridge along x, 1 wide (z) and 1 high */
export const PRISM = new THREE.CylinderGeometry(1, 1, 1, 3)
  .rotateZ(-Math.PI / 2)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.5, 0)
  .scale(1, 1 / 1.5, 1 / Math.sqrt(3));
export const cyl = (seg: number, top = 0.5) => new THREE.CylinderGeometry(top, 0.5, 1, seg).translate(0, 0.5, 0);
export const CYL8 = cyl(8);
export const CYL12 = cyl(12);
export const CONE4 = new THREE.ConeGeometry(0.5 * Math.SQRT2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
export const CONE8 = new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0);
export const BLOB = new THREE.IcosahedronGeometry(0.5, 1);
/** a round treetop, smoother than a BLOB */
export const LEAFY = new THREE.IcosahedronGeometry(0.5, 2);
export const ROCK = new THREE.IcosahedronGeometry(0.5, 0);
/** a bike wheel, upright in the x–y plane */
export const WHEEL = new THREE.TorusGeometry(0.34, 0.035, 4, 14);
export const DOME = new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
export const Y = new THREE.Vector3(0, 1, 0);

/** a shape as it's stored: each corner once, however many triangles meet there */
interface Corners {
  at: Float32Array;
  /** which corners each triangle has */
  of: Uint16Array | Uint32Array;
}

const known = new WeakMap<THREE.BufferGeometry, Corners & { from: THREE.BufferAttribute; version: number }>();

/** The corners of a shape. `apart`: with each triangle's own three, for when no two triangles have the same color. */
function cornersOf(g: THREE.BufferGeometry, apart: boolean): Corners {
  const from = g.getAttribute('position') as THREE.BufferAttribute;
  const index = g.index?.array;
  const n = index?.length ?? from.count;
  const array = from.array as Float32Array;
  if (apart) {
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) at[i * 3 + c] = array[(index ? index[i] : i) * 3 + c];
    return { at, of: Uint32Array.from({ length: n }, (_, i) => i) };
  }
  const had = known.get(g);
  if (had && had.from === from && had.version === from.version) return had;
  // which of the corners kept so far each one is
  const which = new Uint32Array(from.count);
  const at: number[] = [];
  const first = from.count > 60 ? new Map<string, number>() : null;
  for (let i = 0; i < from.count; i++) {
    const [x, y, z] = [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
    let k = -1;
    if (first) k = first.get(`${x} ${y} ${z}`) ?? -1;
    else for (let j = 0; j < at.length && k < 0; j += 3) if (at[j] === x && at[j + 1] === y && at[j + 2] === z) k = j / 3;
    if (k < 0) {
      k = at.length / 3;
      at.push(x, y, z);
      first?.set(`${x} ${y} ${z}`, k);
    }
    which[i] = k;
  }
  const of = new (at.length > 3 * 65_535 ? Uint32Array : Uint16Array)(n);
  for (let i = 0; i < n; i++) of[i] = which[index ? index[i] : i];
  const own = { at: Float32Array.from(at), of, from, version: from.version };
  known.set(g, own);
  return own;
}

/** The same few colors come up hundreds of thousands of times, and three.js reads a string anew each time. */
const colors = new Map<string, { color: THREE.Color; numbers: Float32Array }>();
function lookUp(name: string) {
  let had = colors.get(name);
  if (!had) {
    const color = new THREE.Color(name);
    colors.set(name, (had = { color, numbers: Float32Array.from(color.toArray()) }));
  }
  return had;
}
const numbersOf = (name: string) => lookUp(name).numbers;
/** The color of that name: not to be changed. */
export const colorOf = (name: string): THREE.Color => lookUp(name).color;

/** a shape, or what makes it: that's only asked for if the book doesn't have what it goes into */
export type Shape = THREE.BufferGeometry | (() => THREE.BufferGeometry);
export const made = <T extends object | null>(x: T | (() => T)): T => (typeof x === 'function' ? (x as () => T)() : x);

/** something put in a kit: the shape, where it goes, and its color, or one for each triangle */
interface Part extends Corners {
  colors: Uint8Array;
  /** the same as it came, for a material that needs to know more than where its corners are */
  geo: THREE.BufferGeometry;
  version: number;
  m: THREE.Matrix4;
  color: Float32Array;
}

/** What a kit or a sweep has built, in one material: what covers it, if anything does, its shape, and where each size of its parts ends (farParts.ts). */
export interface Built {
  of: Covering | null;
  g: THREE.BufferGeometry;
  ends?: Ends;
}

/**
 * Collects colored parts and merges them into one mesh. Parts are placed in the current frame (push/pop), so a
 * house can be built in its own coordinates and turned as a whole.
 */
export class Kit {
  private parts: Part[] = [];
  /** roofs and stone walls, by what covers them: each covering is a picture of its own */
  private covered = new Map<Covering, THREE.BufferGeometry[]>();
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  private lamps: Lamp[] = [];
  private plants: TreeSpec[] = [];
  private plumes: Plume[] = [];
  private fires: Fire[] = [];
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private tally = new Tally();

  /** Does snow lie at a spot, in the kit's own coordinates? Said before anything goes in, it'll be on all that's built (snowCap.ts). */
  snowy?: (x: number, y: number, z: number) => boolean;

  /** Does metal shine here (metal.ts)? Said before anything goes in. */
  shines = false;

  /** `instead` says which shape to use for each that's added (rougher.ts) */
  constructor(private instead?: (geo: THREE.BufferGeometry) => THREE.BufferGeometry) {}

  /** `rx` tips it forwards, after turning it by `ry`; `size` makes all in it larger */
  push(x: number, y: number, z: number, ry = 0, rx = 0, size = 1) {
    const f = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z);
    this.frames.push(this.frame.clone().multiply(f));
  }
  pop() {
    this.frames.pop();
  }
  get frame() {
    return this.frames[this.frames.length - 1];
  }

  add(shape: Shape, color: Paint, t: Xf = {}) {
    if (this.tally.skip()) return;
    const geo = made(shape);
    this.part(this.instead?.(geo) ?? geo, color, this.at(t));
  }

  /** Have light come from (x, y, z), for whatever is round there (lampLight.ts). */
  lamp(x: number, y: number, z: number, { reach, pool, ...more }: Light) {
    const size = this.frame.getMaxScaleOnAxis();
    this.lamps.push({ at: this.point(x, y, z), reach: reach * size, pool: pool * size, ...more });
  }

  /** Have smoke come up at (x, y, z) (smoke.ts). */
  smokes(x: number, y: number, z: number, how: Puffs) {
    const by = this.frame.getMaxScaleOnAxis();
    this.plumes.push({ ...how, at: this.point(x, y, z), size: how.size * by, rise: how.rise * by, spread: (how.spread ?? 0) * by });
  }

  /** Have a fire burn with its foot at (x, y, z) (fire.ts), whose light falls on what's round it. */
  burns(x: number, y: number, z: number, how: Flame) {
    const by = this.frame.getMaxScaleOnAxis();
    this.fires.push({ ...how, at: this.point(x, y, z), wide: how.wide * by, tall: how.tall * by });
    this.lamp(x, y + how.tall * 0.5, z, FIRE);
  }

  /** Have something grow at (x, y, z), `h` m tall and `girth` times as wide as usual: the forest draws it (forest.ts). `second` is the color of its flowers or fruit. */
  grow(kind: TreeSpec['kind'], x: number, y: number, z: number, h: number, { color, second = color, girth = 1, ry = 0, snow }: { color: Col; second?: Col; girth?: number; ry?: number; snow?: number }) {
    const e = this.frame.elements;
    const { x: px, y: py, z: pz } = this.point(x, y, z);
    this.plants.push({ kind, x: px, y: py, z: pz, h: h * this.frame.getMaxScaleOnAxis(), girth, rot: ry + Math.atan2(e[8], e[0]), color: new THREE.Color(color), second: asNumber(this.c.set(second)), snow });
  }

  /** a piece of roof or stone wall (roofs.ts and stonework.ts build them), which keeps its place on the picture. What makes it may find that there's nothing to make */
  cover(of: Covering, shape: Shape | (() => THREE.BufferGeometry | null), color: Paint, t: Xf = {}) {
    if (this.tally.skip()) return;
    const geo = made<THREE.BufferGeometry | null>(shape);
    if (!geo) return;
    if (of === 'metal' && this.shines) of = 'tin';
    const had = this.covered.get(of) ?? [];
    this.covered.set(of, had);
    had.push(placed(geo, this.colorsOf(geo, color), new THREE.Matrix4().multiplyMatrices(this.frame, this.at(t)), true));
  }

  private at(t: Xf) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
    this.m.compose(new THREE.Vector3(t.x ?? 0, t.y ?? 0, t.z ?? 0), q, new THREE.Vector3(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
    return this.m;
  }

  /** a unit-height shape (on y = 0) stretched from a to b, `w` thick */
  tube(geo: THREE.BufferGeometry, color: Paint, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    if (this.tally.skip()) return;
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    this.m.compose(a, new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()), new THREE.Vector3(w, len, w));
    this.part(geo, color, this.m);
  }

  /** its one color, or each triangle's: not to be changed */
  private colorsOf(geo: THREE.BufferGeometry, color: Paint) {
    if (typeof color === 'string') return numbersOf(color);
    if (typeof color !== 'function') return Float32Array.from(this.c.set(color).toArray());
    const { at, of } = cornersOf(geo, true);
    const out = new Float32Array(of.length);
    for (let i = 0; i < at.length; i += 9) {
      const own = color((at[i] + at[i + 3] + at[i + 6]) / 3, (at[i + 1] + at[i + 4] + at[i + 7]) / 3, (at[i + 2] + at[i + 5] + at[i + 8]) / 3);
      if (typeof own === 'string') out.set(numbersOf(own), i / 3);
      else this.c.set(own).toArray(out, i / 3);
    }
    return out;
  }

  private part(geo: THREE.BufferGeometry, color: Paint, m: THREE.Matrix4) {
    const colors = this.colorsOf(geo, color);
    const { at: from, of } = cornersOf(geo, colors.length > 3);
    const to = new THREE.Matrix4().multiplyMatrices(this.frame, m);
    const e = to.elements;
    const at = new Float32Array(from.length);
    for (let i = 0; i < from.length; i += 3) {
      const [x, y, z] = [from[i], from[i + 1], from[i + 2]];
      at[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      at[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      at[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    this.parts.push({ at, of, colors: packedColor(colors), color: colors, geo, version: (geo.getAttribute('position') as THREE.BufferAttribute).version, m: to });
  }

  /** this frame's local point in the kit's coordinates */
  point(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.frame);
  }

  /** Lay snow on whatever faces up, instead of the faces it covers. */
  private snowOver(snowy: (x: number, y: number, z: number) => boolean) {
    const clad = [...this.covered.values()].flatMap((geos) => geos.map((geo, i) => ({ geos, geo, i })));
    const shapes = [...this.parts.map(({ at, of }) => Float32Array.from({ length: of.length * 3 }, (_, i) => at[of[Math.floor(i / 3)] * 3 + (i % 3)])), ...clad.map(({ geo }) => geo.getAttribute('position').array)];
    const fresh: THREE.BufferGeometry[] = [];
    snowOn(shapes.map((at) => ({ at, snowy: snowy(at[0], at[1], at[2]) }))).forEach(({ bare, snow }, k) => {
      if (!snow) return;
      const part = this.parts[k];
      if (part) part.of = part.of.filter((_, i) => bare.includes(Math.floor(i / 3)));
      else {
        const { geos, geo, i } = clad[k - this.parts.length];
        geos[i] = only(geo, bare);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(snow, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: (snow.length / 3) * 2 }, (_, i) => snow[Math.floor(i / 2) * 3 + (i % 2) * 2] / SPAN_M), 2));
      g.computeVertexNormals();
      fresh.push(placed(g, Float32Array.from(lit({ of: 'snow', color: SNOW }).toArray()), new THREE.Matrix4(), true));
    });
    if (fresh.length) this.covered.set('snow', [...(this.covered.get('snow') ?? []), ...fresh]);
    this.parts = this.parts.filter((p) => p.of.length);
    for (const [of, geos] of this.covered) this.covered.set(of, geos.filter((g) => g.getAttribute('position').count));
  }

  /** One mesh, with what's covered hung from it. Its largest parts come first (farParts.ts), unless they're to stay `inOrder`. */
  build(mat: THREE.Material, { inOrder = false } = {}): THREE.Mesh | null {
    const mesh = hung(
      this.tally.ready(() => this.shapes(mat, inOrder)).map(({ of, g, ends }) => {
        const m = new THREE.Mesh(g, of ? coveringFor(mat, of) : mat);
        if (ends) m.userData.ends = ends;
        return m;
      }),
    );
    if (mesh && this.lamps.length) mesh.userData.lamps = this.lamps;
    const { plants, plumes, fires } = this;
    for (const [name, some] of Object.entries({ plants, plumes, fires })) {
      if (!some.length) continue;
      if (!mesh) throw new Error(`there has to be something built where there are ${name}`);
      mesh.userData[name] = some;
    }
    this.lamps = [];
    this.plants = [];
    this.plumes = [];
    this.fires = [];
    return mesh;
  }

  private shapes(mat: THREE.Material, inOrder: boolean): Built[] {
    if (this.snowy) this.snowOver(this.snowy);
    // a material with a picture has to know where on it each part is
    const pictured = !!(mat as THREE.MeshLambertMaterial).map;
    const all: Built[] = this.parts.length ? [{ of: null, ...(flat(mat) ? joined(this.parts, inOrder) : merged(this.parts.map((p) => whole(p, pictured)), inOrder)) }] : [];
    for (const [of, geos] of this.covered) all.push({ of, ...merged(geos, inOrder) });
    this.parts = [];
    this.covered.clear();
    // that's how the scene wants it, and the book too
    return inScene() && !inOrder ? all.map((b) => ({ ...b, g: slimmed(b.g, b.of ? coveringFor(mat, b.of) : mat, true) })) : all;
  }
}

/** The first of them, with the others hung from it. */
export function hung([first, ...others]: THREE.Mesh[]): THREE.Mesh | null {
  if (!first) return null;
  for (const m of others) first.add(m);
  return first;
}

/** Only those triangles of a shape, by number, each of which has its own corners. */
function only(geo: THREE.BufferGeometry, which: number[]) {
  const g = new THREE.BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(geo.attributes) as [string, THREE.BufferAttribute][]) {
    const each = itemSize * 3;
    const kept = new Float32Array(which.length * each);
    which.forEach((i, k) => {
      for (let c = 0; c < each; c++) kept[k * each + c] = array[i * each + c];
    });
    g.setAttribute(name, new THREE.BufferAttribute(kept, itemSize));
  }
  return g;
}

/** A shape in its place, each triangle with its own corners. */
function placed(geo: THREE.BufferGeometry, colors: Float32Array, m: THREE.Matrix4, pictured: boolean) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!pictured) g.deleteAttribute('uv');
  g.clearGroups();
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  const each = colors.length > 3;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) col[i * 3 + c] = colors[(each ? Math.floor(i / 3) * 3 : 0) + c];
  g.applyMatrix4(m);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const whole = ({ geo, version, color, m }: Part, pictured: boolean) => {
  if ((geo.getAttribute('position') as THREE.BufferAttribute).version !== version) throw new Error('a shape was changed after it went into a kit');
  return placed(geo, color, m, pictured);
};

/** All the parts as one shape, for a material that works out for itself which way its faces look: the corners are shared, and colors take 4 bytes (slim.ts). */
function joined(all: Part[], inOrder: boolean) {
  const sized = all.map((p) => ({ p, count: p.of.length, size: inOrder ? 0 : sizeOf(p.at, p.of) }));
  if (!inOrder) sized.sort((a, b) => b.size - a.size);
  const corners = all.reduce((n, p) => n + p.at.length / 3, 0);
  const at = new Float32Array(corners * 3);
  const colors = new Uint8Array(corners * 4);
  const of = new (corners > 65_535 ? Uint32Array : Uint16Array)(sized.reduce((n, p) => n + p.count, 0));
  let [n, k] = [0, 0];
  for (const { p } of sized) {
    at.set(p.at, n * 3);
    const own = p.at.length / 3;
    const each = p.colors.length > 4;
    for (let i = 0; i < own; i++) for (let c = 0; c < 4; c++) colors[(n + i) * 4 + c] = p.colors[(each ? Math.floor(i / 3) * 4 : 0) + c];
    for (let i = 0; i < p.of.length; i++) of[k++] = p.of[i] + n;
    n += own;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
  g.setIndex(new THREE.BufferAttribute(of, 1));
  g.computeBoundingSphere();
  return { g, ends: inOrder ? undefined : endsOf(sized) };
}

function merged(parts: THREE.BufferGeometry[], inOrder: boolean) {
  const { geos, ends } = inOrder ? { geos: parts, ends: undefined } : largestFirst(parts);
  const g = mergeGeometries(geos);
  geos.forEach((x) => x.dispose());
  g.computeBoundingSphere();
  return { g, ends };
}
