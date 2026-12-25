/** What the landmarks and the railway are built from: unit shapes, and a kit that merges colored parts into one mesh. */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { coveringFor, type Covering } from './coverings';
import { largestFirst } from './farParts';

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

/**
 * Collects colored parts and merges them into one mesh. Parts are placed in the current frame (push/pop), so a
 * house can be built in its own coordinates and turned as a whole.
 */
export class Kit {
  private geos: THREE.BufferGeometry[] = [];
  /** roofs and stone walls, by what covers them: each covering is a picture of its own */
  private covered = new Map<Covering, THREE.BufferGeometry[]>();
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  private m = new THREE.Matrix4();
  private c = new THREE.Color();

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

  add(geo: THREE.BufferGeometry, color: Paint, t: Xf = {}) {
    this.geos.push(this.place(geo, color, this.at(t)));
  }

  /** a piece of roof or stone wall (roofs.ts and stonework.ts build them), which keeps its place on the picture */
  cover(of: Covering, geo: THREE.BufferGeometry, color: Col, t: Xf = {}) {
    this.covered.set(of, [...(this.covered.get(of) ?? []), this.place(geo, color, this.at(t), true)]);
  }

  private at(t: Xf) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0));
    this.m.compose(new THREE.Vector3(t.x ?? 0, t.y ?? 0, t.z ?? 0), q, new THREE.Vector3(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
    return this.m;
  }

  /** a unit-height shape (on y = 0) stretched from a to b, `w` thick */
  tube(geo: THREE.BufferGeometry, color: Paint, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    this.m.compose(a, new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()), new THREE.Vector3(w, len, w));
    this.geos.push(this.place(geo, color, this.m));
  }

  private place(geo: THREE.BufferGeometry, color: Paint, m: THREE.Matrix4, pictured = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!pictured) g.deleteAttribute('uv');
    g.clearGroups();
    const at = g.getAttribute('position');
    const n = at.count;
    const col = new Float32Array(n * 3);
    if (typeof color !== 'function') this.c.set(color);
    for (let i = 0; i < n; i++) {
      if (typeof color === 'function' && i % 3 === 0)
        this.c.set(color((at.getX(i) + at.getX(i + 1) + at.getX(i + 2)) / 3, (at.getY(i) + at.getY(i + 1) + at.getY(i + 2)) / 3, (at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2)) / 3));
      this.c.toArray(col, i * 3);
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.frame, m));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  /** this frame's local point in the kit's coordinates */
  point(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.frame);
  }

  /** One mesh, with what's covered hung from it. Its largest parts come first (farParts.ts), unless they're to stay `inOrder`. */
  build(mat: THREE.Material, { inOrder = false } = {}): THREE.Mesh | null {
    const meshes = this.geos.length ? [merged(this.geos, mat, inOrder)] : [];
    for (const [of, geos] of this.covered) meshes.push(merged(geos, coveringFor(mat, of), inOrder));
    this.geos = [];
    this.covered.clear();
    return hung(meshes);
  }
}

/** The first of them, with the others hung from it. */
export function hung([first, ...others]: THREE.Mesh[]): THREE.Mesh | null {
  if (!first) return null;
  for (const m of others) first.add(m);
  return first;
}

function merged(parts: THREE.BufferGeometry[], mat: THREE.Material, inOrder: boolean) {
  const { geos, ends } = inOrder ? { geos: parts, ends: undefined } : largestFirst(parts);
  const g = mergeGeometries(geos);
  geos.forEach((x) => x.dispose());
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, mat);
  if (ends) mesh.userData.ends = ends;
  return mesh;
}
