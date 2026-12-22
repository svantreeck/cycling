/**
 * The people of the 3D world: egg-shaped, painted like wooden toys, with a face, hair and sometimes a bobble hat. They
 * have no legs: they rock. A group of them is four draw calls, however many there are.
 */
import * as THREE from 'three';
import { lively } from './effects';
import { Kit, pick, rng, ROCK } from './kit';
import { fineShadow } from './sunShadow';

/** a grown-up's height (m), and how far out everyone's widest part reaches, of their height: no wider than the rider's bars */
export const TALL_M = 1.3;
export const WIDE = 0.25;
/** how far up the egg is widest, and where the clothes end and the face begins, of its height */
const WAIST = 0.36;
const NECK = 0.57;

const SKINS = ['#f1c7a5', '#d9a47e', '#a86f4c', '#6b4530'];
const HAIR = ['#2b1d16', '#5a3a22', '#8a5a2c', '#d9ab5a', '#a8452a', '#b9b4ad', '#1c1a22'];
const HATS = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#f6f1e4', '#8a4fb0'];
const HAT_SHARE = 0.3;

/** how far out the egg reaches at height `y` (0…1) */
const reach = (y: number) => {
  const u = y < WAIST ? (WAIST - y) / WAIST : (y - WAIST) / (1 - WAIST);
  return WIDE * Math.sqrt(Math.max(0, 1 - u * u));
};

/** The part of the egg from `from` to `to`, `grow` times as wide, smooth all over. */
function slice(from: number, to: number, rings: number, grow = 1) {
  const pts = Array.from({ length: rings + 1 }, (_, i) => {
    const y = from + ((to - from) * i) / rings;
    return new THREE.Vector2(reach(y) * grow, y);
  });
  const g = new THREE.LatheGeometry(pts, 14);
  const [pos, nor] = [g.getAttribute('position'), g.getAttribute('normal')];
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) - WAIST;
    // square to an egg, so slices meet without a crease
    n.set(pos.getX(i) / WIDE ** 2, h / (h < 0 ? WAIST : 1 - WAIST) ** 2, pos.getZ(i) / WIDE ** 2).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** Shapes one unit tall, on y = 0 and facing +z. What's white takes each person's own colour; the rest is tinted by it. */
function shapes() {
  const shape = (paint: (k: Kit) => void) => {
    const k = new Kit();
    paint(k);
    return k.build(new THREE.Material())!.geometry;
  };
  /** something small on the front of the face */
  const face = (k: Kit, color: string, x: number, y: number, sx: number, sy: number, sz: number) => k.add(ROCK, color, { x, y, z: Math.sqrt(reach(y) ** 2 - x * x), sx, sy, sz });
  return {
    body: shape((k) => {
      k.add(slice(0, 0.2, 3), '#5b5f70');
      k.add(slice(0.2, NECK, 3), '#ffffff');
      // arms by their sides
      for (const s of [-1, 1]) k.add(ROCK, '#e4e4e4', { x: s * (reach(0.4) + 0.01), y: 0.4, z: 0.04, rz: s * 0.25, sx: 0.09, sy: 0.25, sz: 0.12 });
    }),
    head: shape((k) => {
      k.add(slice(NECK, 1, 5), '#ffffff');
      for (const s of [-1, 1]) {
        face(k, '#17141c', s * 0.075, 0.745, 0.046, 0.075, 0.035);
        face(k, '#ffa896', s * 0.13, 0.67, 0.055, 0.036, 0.03);
      }
      face(k, '#f2c4b0', 0, 0.7, 0.04, 0.038, 0.05);
      const smile = new THREE.TorusGeometry(0.048, 0.008, 3, 6, Math.PI * 0.8).rotateZ(Math.PI * 1.1);
      k.add(smile, '#5a2a2a', { y: 0.675, z: reach(0.64) + 0.004 });
    }),
    // tipped back, off the forehead
    hair: shape((k) => k.add(slice(0.76, 1, 4, 1.13).translate(0, -0.76, 0), '#ffffff', { y: 0.795, z: -0.01, rx: -0.2, sy: 1.1 })),
    hat: shape((k) => {
      k.add(slice(0.8, 1, 4, 1.3).translate(0, -0.8, 0), '#ffffff', { y: 0.845, z: -0.008, rx: -0.14, sy: 1.16 });
      k.add(new THREE.IcosahedronGeometry(0.5, 1), '#f4efe6', { y: 1.09, z: -0.07, sx: 0.11, sy: 0.11, sz: 0.11 });
    }),
  };
}
let made: ReturnType<typeof shapes> | undefined;

export interface Stance {
  /** the way they face: 0 is +z */
  ry: number;
  /** height (m) */
  tall: number;
  /** rocking to the side, and forwards (radians) */
  roll?: number;
  tip?: number;
}

export class Weebles {
  readonly group = new THREE.Group();
  private parts: { body: THREE.InstancedMesh; head: THREE.InstancedMesh; hair: THREE.InstancedMesh; hat: THREE.InstancedMesh };
  private hatted: boolean[];
  private m = new THREE.Matrix4();
  private none = new THREE.Matrix4().makeScale(0, 0, 0);
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  /** one for each shirt; place() each of them, then settle() */
  constructor(shirts: THREE.ColorRepresentation[], seed: number, shadows: boolean) {
    const rand = rng(seed);
    const mat = lively(new THREE.MeshLambertMaterial({ vertexColors: true }));
    // each world throws its shapes away with everything else in it, so it gets copies
    made ??= shapes();
    const part = (g: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(g.clone(), mat, shirts.length);
      this.group.add(mesh);
      return mesh;
    };
    this.parts = { body: part(made.body), head: part(made.head), hair: part(made.hair), hat: part(made.hat) };
    this.parts.body.castShadow = this.parts.head.castShadow = shadows;
    if (shadows) for (const m of [this.parts.hair, this.parts.hat]) fineShadow(m);
    const c = new THREE.Color();
    this.hatted = shirts.map((shirt, i) => {
      this.parts.body.setColorAt(i, c.set(shirt));
      this.parts.head.setColorAt(i, c.set(pick(rand, SKINS)));
      this.parts.hair.setColorAt(i, c.set(pick(rand, HAIR)));
      this.parts.hat.setColorAt(i, c.set(pick(rand, HATS)));
      return rand() < HAT_SHARE;
    });
  }

  /** how many are drawn: the first so many */
  get count() {
    return this.parts.body.count;
  }
  set count(n: number) {
    for (const m of Object.values(this.parts)) m.count = n;
  }

  /** Stand person `i` with the bottom of the egg at x, y, z. */
  place(i: number, x: number, y: number, z: number, { ry, tall, roll = 0, tip = 0 }: Stance) {
    this.q.setFromEuler(this.e.set(tip, ry, roll, 'YXZ'));
    this.m.compose(this.p.set(x, y, z), this.q, this.s.setScalar(tall));
    const { body, head, hair, hat } = this.parts;
    for (const mesh of [body, head, hair]) mesh.setMatrixAt(i, this.m);
    hat.setMatrixAt(i, this.hatted[i] ? this.m : this.none);
  }

  /** after placing some */
  moved() {
    for (const m of Object.values(this.parts)) m.instanceMatrix.needsUpdate = true;
  }

  /** after placing all: work out where they are, for skipping them when out of view. They may stray `room` metres from there. */
  settle(room: number) {
    const all = Object.values(this.parts);
    this.parts.body.computeBoundingSphere();
    const around = this.parts.body.boundingSphere!;
    around.radius += room + TALL_M;
    for (const m of all) m.boundingSphere = around.clone();
  }
}
