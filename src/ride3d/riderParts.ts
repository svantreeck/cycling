/** What the rider and bike are built from: rounded shapes made of rings, and a batch that merges parts by material. */
import * as THREE from 'three/webgpu';
import { flat } from './slim';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One ring of a loft: an ellipse round `c`, reaching `a` one way and `b` the other. */
export interface Ring {
  c: THREE.Vector3;
  a: THREE.Vector3;
  b: THREE.Vector3;
  /** how far it reaches on the `-b` side, as a share of `b` (1 unless given): 0.4 makes a flat underside */
  under?: number;
  /** how far along the texture it is, 0…1; by its place in the row unless given */
  along?: number;
}

export interface LoftOpts {
  seg?: number;
  /** only part of the way round (radians; 0 is along `a`, π/2 along `b`), leaving the shape open: for panels */
  arc?: [number, number];
  /** texture repeats round it and along it */
  repeat?: [number, number];
}

/** A skin stretched over a row of rings, closed at both ends unless it's only an arc. */
export function loft(rings: Ring[], { seg = 12, arc, repeat = [1, 1] }: LoftOpts = {}) {
  const [from, to] = arc ?? [0, Math.PI * 2];
  // facing outwards whichever way round the rings are given
  const along = new THREE.Vector3().subVectors(rings[rings.length - 1].c, rings[0].c);
  const outward = new THREE.Vector3().crossVectors(rings[0].a, rings[0].b).dot(along) > 0;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tri = (a: number, b: number, c: number) => (outward ? idx.push(a, b, c) : idx.push(a, c, b));
  rings.forEach((r, j) => {
    for (let i = 0; i <= seg; i++) {
      const t = from + ((to - from) * i) / seg;
      const s = Math.sin(t);
      const p = r.c.clone().addScaledVector(r.a, Math.cos(t)).addScaledVector(r.b, s < 0 ? s * (r.under ?? 1) : s);
      pos.push(p.x, p.y, p.z);
      uv.push((i / seg) * repeat[0], (r.along ?? j / (rings.length - 1)) * repeat[1]);
    }
  });
  const w = seg + 1;
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * w + i;
      tri(a, a + 1, a + w);
      tri(a + 1, a + w + 1, a + w);
    }
  if (!arc)
    for (const end of [0, rings.length - 1]) {
      // with corners of its own, or the light would run on round its edge
      const { c } = rings[end];
      const mid = pos.length / 3;
      pos.push(c.x, c.y, c.z, ...pos.slice(end * w * 3, (end * w + seg) * 3));
      uv.push(0, 0, ...uv.slice(end * w * 2, (end * w + seg) * 2));
      for (let i = 0; i < seg; i++) {
        const [a, b] = [mid + 1 + i, mid + 1 + ((i + 1) % seg)];
        if (end) tri(a, b, mid);
        else tri(b, a, mid);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // the corners from there on are those of its flat ends
  if (!arc) g.userData.ends = rings.length * w;
  return facing(g, w);
}

/** Which way a skin faces at its corners, `w` of them to a ring. */
export function facing(g: THREE.BufferGeometry, w: number) {
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
  // the first and last point of a closed ring are the same place: one direction for both, or a seam shows on smooth skin
  for (let a = 0; a < (g.userData.ends ?? 0); a += w) {
    const z = a + w - 1;
    p.fromBufferAttribute(n, a).add(q.fromBufferAttribute(n, z)).normalize();
    n.setXYZ(a, p.x, p.y, p.z);
    n.setXYZ(z, p.x, p.y, p.z);
  }
  return g;
}

/**
 * An arm or leg piece, one unit long from y = -0.5 to 0.5, for placeLimb. Each step is [how far along (0…1), radius,
 * and how far it bulges to the back (+z)].
 */
export function limb(steps: [number, number, number?][], seg = 9, repeat?: [number, number]) {
  return loft(
    steps.map(([t, r, back = 0]) => ({ c: v(0, t - 0.5, back), a: v(r, 0, 0), b: v(0, 0, r) })),
    { seg, repeat },
  );
}

const basis = new THREE.Matrix4();

/**
 * Put it at a, with its y toward b. Its x stays level across the rider, so a calf stays at the back however the leg swings
 * (the shortest turn onto the new direction would spin it round as the shin passes upright).
 */
export function aim(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const y = new THREE.Vector3().subVectors(b, a).normalize();
  const x = X.clone().addScaledVector(y, -y.x).normalize();
  o.position.copy(a);
  o.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
}

/** Stretch a unit-long piece from a to b. */
export function placeLimb(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  aim(o, a, b);
  o.position.add(b).multiplyScalar(0.5);
  o.scale.set(1, a.distanceTo(b), 1);
}

/** Nothing about how it's drawn but its color or those of its corners, whether it shines by itself, and whether its faces show. */
export function plain(m: THREE.Material): m is THREE.MeshLambertMaterial {
  const { isMeshLambertMaterial, map, envMap } = m as THREE.MeshLambertMaterial;
  return !!isMeshLambertMaterial && !map && !envMap && m.side === THREE.FrontSide && !Object.keys(m.userData).length;
}

const corners = (g: THREE.BufferGeometry) => g.getAttribute('position').count;

/** A shape whose corners are listed for its faces, each only once where faces share it. */
export function indexed(g: THREE.BufferGeometry) {
  if (g.index) return g;
  const all = new Uint32Array(corners(g));
  for (let i = 0; i < all.length; i++) all[i] = i;
  return g.setIndex(new THREE.BufferAttribute(all, 1));
}

/** Shapes that say the same things about their corners, as one. */
export function merged(shapes: THREE.BufferGeometry[]) {
  const n = shapes.reduce((sum, g) => sum + corners(g), 0);
  const out = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(shapes[0].attributes)) {
    const to = new (array.constructor as Float32ArrayConstructor)(n * itemSize);
    let at = 0;
    for (const g of shapes) {
      const from = g.getAttribute(name).array;
      to.set(from, at);
      at += from.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(to, itemSize, normalized));
  }
  if (!shapes[0].index) return out;
  const index = new (n > 65_535 ? Uint32Array : Uint16Array)(shapes.reduce((sum, g) => sum + g.index!.count, 0));
  let [at, first] = [0, 0];
  for (const g of shapes) {
    const from = g.index!.array;
    for (let i = 0; i < from.length; i++) index[at++] = from[i] + first;
    first += corners(g);
  }
  return out.setIndex(new THREE.BufferAttribute(index, 1));
}

/** Collects parts and merges those of one material into one mesh, so more detail doesn't mean more draw calls. */
export class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** Another shape, which may go into more than one: it stays as it is. */
  add(mat: THREE.Material, geo: THREE.BufferGeometry, m?: THREE.Matrix4) {
    let g = new THREE.BufferGeometry().setIndex(geo.index);
    for (const [name, about] of Object.entries(geo.attributes)) {
      // only what it needs
      if (plain(mat) && (name === 'uv' || (name === 'normal' && flat(mat)))) continue;
      g.setAttribute(name, m ? about.clone() : about);
    }
    // smooth faces share their corners, which leaves fewer to work out; flat ones have a way to face each
    g = !flat(mat) ? indexed(g) : g.index ? g.toNonIndexed() : g;
    if (m) g.applyMatrix4(m);
    this.parts.set(mat, [...(this.parts.get(mat) ?? []), g]);
    return this;
  }

  /** a shape moved to a point, and turned */
  at(mat: THREE.Material, geo: THREE.BufferGeometry, p: THREE.Vector3, rx = 0, ry = 0, rz = 0) {
    return this.add(mat, geo, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(p));
  }

  box(mat: THREE.Material, p: THREE.Vector3, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    return this.at(mat, new THREE.BoxGeometry(w, h, d), p, rx, ry, rz);
  }

  /** a tube from a to b; `aero` stretches it front to back into a blade */
  tube(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, { end = r, seg = 8, aero = 1 } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, dir.divideScalar(len)), new THREE.Vector3(1 / Math.sqrt(aero), 1, aero));
    return this.add(mat, new THREE.CylinderGeometry(end, r, len, seg), m);
  }

  /** a tube bent through several points */
  bend(mat: THREE.Material, pts: THREE.Vector3[], r: number, steps = 14, seg = 7) {
    return this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35), steps, r, seg));
  }

  /** a limb piece from a to b (see limb) */
  limb(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, steps: [number, number, number?][], seg?: number, repeat?: [number, number]) {
    const o = new THREE.Object3D();
    placeLimb(o, a, b);
    o.updateMatrix();
    return this.add(mat, limb(steps, seg, repeat), o.matrix);
  }

  build(parent: THREE.Object3D) {
    for (const [mat, geos] of this.parts) {
      parent.add(new THREE.Mesh(merged(geos), mat));
    }
    this.parts.clear();
    return parent;
  }
}

/** Free the shapes, materials and pictures of a thing that's no longer drawn. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    letGo(m.geometry);
    if (o instanceof THREE.InstancedMesh) letGo(o);
    for (const x of ([] as THREE.Material[]).concat(m.material ?? [])) {
      letGo((x as THREE.SpriteMaterial).map);
      letGo(x);
    }
  });
}

/** three.js breaks off over what never got to the graphics card because that failed. Nothing is left to free then, and the page mustn't break over it. */
export function letGo(x: { dispose(): void } | null | undefined) {
  try {
    x?.dispose();
  } catch (e) {
    console.warn('Not on the graphics card', e);
  }
}
