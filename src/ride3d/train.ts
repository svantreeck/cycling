/** Hollowbrook's steam train: a green engine and its tender, four carriages in crimson and cream, and a red caboose. */
import * as THREE from 'three/webgpu';
import { NECK, slice } from './egg';
import { BOX, CONE4, CYL12, CYL8, Kit, shade } from './kit';
import { asLight } from './lights';
import type { Rail } from './rail';
import { HIDE_M, TRAIN_M, type TrainAt } from './trainRun';

const CARS = 4;
const ENGINE_M = 10.6;
const TENDER_M = 6.4;
const CABOOSE_M = 8.4;
const GAP_M = 0.6;
const CAR_M = (TRAIN_M - ENGINE_M - TENDER_M - CABOOSE_M - GAP_M * (CARS + 2)) / CARS;
/** the driving wheels */
const WHEEL_R = 0.88;
const CRANK_R = 0.36;
const DRIVERS_Z = [-1.9, 0.1, 2.1];

const GREEN = '#1f6b45';
const GREEN_DARK = '#17513a';
const BLACK = '#25262b';
const BRASS = '#e0b050';
const RED = '#b8332a';
const CRIMSON = '#8e2a2c';
const CREAM = '#f3e6c8';
const GOLD = '#d9b45a';

/** a disc on its side: 1 across and 1 thick, turning about x */
const DISC = new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateZ(Math.PI / 2);
/** a barrel along z: 1 across and 1 long, about its middle */
const BARREL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2);
const PUFF = new THREE.IcosahedronGeometry(1, 1);
const PUFF_LIFE_S = 3.4;

interface Car {
  obj: THREE.Group;
  /** from the front of the train to its middle, and how far either side of that its wheels are */
  mid: number;
  reach: number;
}

export class Train {
  readonly group = new THREE.Group();
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private glow = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private cars: Car[] = [];
  private axles: THREE.Object3D[] = [];
  private rods!: THREE.Object3D;
  private turn = 0;
  private puffs: THREE.InstancedMesh;
  private smoke: { at: THREE.Vector3; age: number; size: number }[] = [];
  private sincePuff = 0;
  private dummy = new THREE.Object3D();

  constructor(
    private rail: Rail,
    private dusk: boolean,
    private low: boolean,
  ) {
    let at = 0;
    const couple = (obj: THREE.Group, length: number) => {
      this.cars.push({ obj, mid: at + length / 2, reach: length * 0.32 });
      this.group.add(obj);
      at += length + GAP_M;
    };
    couple(this.engine(), ENGINE_M);
    couple(this.tender(), TENDER_M);
    for (let i = 0; i < CARS; i++) couple(this.carriage(), CAR_M);
    couple(this.caboose(), CABOOSE_M);

    const n = Math.ceil(PUFF_LIFE_S / this.puffEvery());
    this.puffs = new THREE.InstancedMesh(PUFF, new THREE.MeshLambertMaterial({ color: dusk ? '#d9c2bd' : '#fbfaf7', emissive: dusk ? '#3a2830' : '#4a4a4a', transparent: true, opacity: 0.8, flatShading: true }), n + 1);
    this.puffs.count = 0;
    this.puffs.frustumCulled = false;
    this.group.add(this.puffs);
  }

  private puffEvery() {
    return this.low ? 0.3 : 0.17;
  }

  private finish(obj: THREE.Group, k: Kit, glow?: Kit) {
    const m = k.build(this.solid);
    if (m) {
      m.castShadow = m.receiveShadow = !this.low;
      obj.add(m);
    }
    const g = glow?.build(this.glow);
    if (g) obj.add(g);
    return obj;
  }

  // every vehicle: +z is forward, y = 0 on the rails, about its own middle

  private engine() {
    const obj = new THREE.Group();
    const k = new Kit();
    const glow = new Kit();
    // frames and running boards
    k.add(BOX, BLACK, { y: 0.75, z: -0.2, sx: 1.5, sy: 0.6, sz: 9.6 });
    for (const x of [-1.12, 1.12]) {
      k.add(BOX, BLACK, { x, y: 1.52, z: 0.9, sx: 0.62, sy: 0.12, sz: 7.4 });
      k.add(BOX, RED, { x: x * 1.26, y: 1.42, z: 0.9, sx: 0.06, sy: 0.22, sz: 7.4 });
      // splashers over the driving wheels, just inside them
      for (const z of DRIVERS_Z) k.add(DISC, GREEN_DARK, { x: x * 0.54, y: 1.15, z, sx: 0.2, sy: 1.9, sz: 1.9 });
      // cylinders, low down at the front
      k.add(BARREL, GREEN_DARK, { x, y: 0.95, z: 3.75, sx: 0.72, sy: 0.72, sz: 1.35 });
      k.add(BARREL, BRASS, { x, y: 0.95, z: 4.45, sx: 0.5, sy: 0.5, sz: 0.1 });
    }
    // boiler, with brass bands, and the black smokebox in front of it
    k.add(BARREL, GREEN, { y: 2.45, z: 0.7, sx: 1.95, sy: 1.95, sz: 5.2 });
    for (const z of [-1.2, 0.4, 2, 3.25]) k.add(BARREL, BRASS, { y: 2.45, z, sx: 2.01, sy: 2.01, sz: 0.1 });
    k.add(BARREL, BLACK, { y: 2.45, z: 4, sx: 2.03, sy: 2.03, sz: 1.5 });
    k.add(BARREL, '#3a3b42', { y: 2.45, z: 4.78, sx: 1.5, sy: 1.5, sz: 0.12 });
    k.add(BARREL, BRASS, { y: 2.45, z: 4.88, sx: 0.28, sy: 0.28, sz: 0.12 });
    k.add(BOX, BLACK, { y: 1.2, z: 3.9, sx: 1.5, sy: 0.6, sz: 1.5 });
    // chimney with a flared top, dome, safety valve and whistle
    k.add(CYL12, BLACK, { y: 3.35, z: 4.05, sx: 0.55, sy: 0.95, sz: 0.55 });
    k.add(CYL12, '#c98a3a', { y: 4.25, z: 4.05, sx: 0.78, sy: 0.16, sz: 0.78 });
    k.add(CYL12, BRASS, { y: 3.3, z: 1.6, sx: 0.8, sy: 0.4, sz: 0.8 });
    k.add(new THREE.SphereGeometry(0.4, 10, 6), BRASS, { y: 3.7, z: 1.6 });
    k.add(CYL8, BRASS, { y: 3.35, z: -0.6, sx: 0.34, sy: 0.55, sz: 0.34 });
    // cab
    k.add(BOX, GREEN, { y: 1.35, z: -3.15, sx: 2.6, sy: 1.35, sz: 2.4 });
    for (const x of [-1.25, 1.25]) for (const z of [-4.25, -2.05]) k.add(BOX, GREEN, { x, y: 2.7, z, sx: 0.12, sy: 1.15, sz: 0.22 });
    k.add(BOX, GREEN, { y: 2.7, z: -2.02, sx: 2.6, sy: 1.15, sz: 0.1 });
    for (const x of [-0.95, 0.95]) k.add(BOX, this.dusk ? '#ffcf6b' : '#9fc3cf', { x, y: 3.05, z: -1.95, sx: 0.5, sy: 0.55, sz: 0.06 });
    k.add(BOX, BLACK, { y: 3.85, z: -3.15, sx: 2.9, sy: 0.12, sz: 2.9 });
    k.add(BOX, BLACK, { y: 3.97, z: -3.15, sx: 2.1, sy: 0.12, sz: 2.9 });
    for (const g of [-1, 1]) k.add(BOX, GOLD, { x: g * 1.31, y: 1.75, z: -3.15, sx: 0.03, sy: 0.5, sz: 1.2 });
    // the driver, leaning out
    k.add(BOX, '#2f4a78', { x: 0.9, y: 2.6, z: -3.2, sx: 0.5, sy: 0.6, sz: 0.4 });
    k.add(new THREE.SphereGeometry(0.2, 8, 6), '#d9a077', { x: 0.95, y: 3.4, z: -3.15 });
    // buffer beam, buffers, lamps, and the small wheels in front
    k.add(BOX, RED, { y: 0.85, z: 4.75, sx: 2.5, sy: 0.55, sz: 0.2 });
    for (const x of [-0.85, 0.85]) k.add(BARREL, '#8d9096', { x, y: 1.12, z: 5.05, sx: 0.42, sy: 0.42, sz: 0.45 });
    for (const [x, y] of [[0, 3.55], [-0.85, 1.55], [0.85, 1.55]]) (this.dusk ? glow : k).add(BOX, '#fff1c4', { x, y, z: 4.86, sx: 0.26, sy: 0.3, sz: 0.2 });
    for (const x of [-0.8, 0.8]) for (const z of [3.5, 4.4]) k.add(DISC, '#3a3b42', { x, y: 0.42, z, sx: 0.14, sy: 0.84, sz: 0.84 });
    this.finish(obj, k, glow);

    // driving wheels: each pair turns together
    for (const z of DRIVERS_Z) {
      const w = new Kit();
      for (const x of [-0.8, 0.8]) {
        w.add(new THREE.TorusGeometry(WHEEL_R - 0.09, 0.1, 5, 18).rotateY(Math.PI / 2), BLACK, { x });
        w.add(DISC, RED, { x, sx: 0.18, sy: 0.4, sz: 0.4 });
        for (let i = 0; i < 5; i++) w.add(new THREE.BoxGeometry(0.09, WHEEL_R * 1.8, 0.1), RED, { x, rx: (i / 5) * Math.PI });
      }
      const axle = this.finish(new THREE.Group(), w);
      axle.position.set(0, WHEEL_R, z);
      this.axles.push(axle);
      obj.add(axle);
    }
    // the rods that join them, going round with their cranks
    const r = new Kit();
    for (const x of [-1.02, 1.02]) {
      r.add(new THREE.BoxGeometry(0.1, 0.2, 4.3), '#c9ccd2', { x, z: 0.1 });
      r.add(new THREE.BoxGeometry(0.09, 0.15, 2.4), '#c9ccd2', { x: x * 1.1, z: 1.5 });
    }
    this.rods = this.finish(new THREE.Group(), r);
    obj.add(this.rods);
    return obj;
  }

  private tender() {
    const k = new Kit();
    k.add(BOX, BLACK, { y: 0.7, sx: 2, sy: 0.55, sz: 6.2 });
    k.add(BOX, GREEN, { y: 1.25, sx: 2.6, sy: 1.6, sz: 6 });
    k.add(BOX, GREEN_DARK, { y: 2.8, sx: 2.75, sy: 0.12, sz: 6.15 });
    for (const x of [-1.31, 1.31]) k.add(BOX, GOLD, { x, y: 1.95, sx: 0.03, sy: 0.12, sz: 4.6 });
    // coal
    for (const [x, z, s] of [[0, 1.4, 1.5], [0.4, 0.2, 1.3], [-0.45, 0.4, 1.2], [0.1, -1, 1.2]]) k.add(new THREE.IcosahedronGeometry(0.5, 0), '#1b1b1f', { x, y: 2.95, z, sx: s * 1.2, sy: s * 0.8, sz: s * 1.3 });
    this.wheels(k, [-2, 0, 2]);
    return this.finish(new THREE.Group(), k);
  }

  private carriage() {
    const k = new Kit();
    const glow = new Kit();
    const L = CAR_M;
    k.add(BOX, BLACK, { y: 0.75, sx: 2.1, sy: 0.4, sz: L - 0.2 });
    k.add(BOX, CRIMSON, { y: 1.1, sx: 2.7, sy: 1.15, sz: L });
    k.add(BOX, CREAM, { y: 2.25, sx: 2.7, sy: 1.2, sz: L });
    k.add(BOX, GOLD, { y: 2.2, sx: 2.74, sy: 0.07, sz: L + 0.02 });
    // a rounded roof, in three steps
    k.add(BOX, '#565760', { y: 3.45, sx: 2.85, sy: 0.16, sz: L + 0.2 });
    k.add(BOX, '#62636d', { y: 3.61, sx: 2.3, sy: 0.16, sz: L + 0.2 });
    k.add(BOX, '#6d6e78', { y: 3.77, sx: 1.5, sy: 0.12, sz: L + 0.2 });
    const n = 7;
    for (const g of [-1, 1])
      for (let i = 0; i < n; i++) {
        const z = (i - (n - 1) / 2) * ((L - 1.2) / (n - 1));
        // a door at each end and in the middle
        if (i % 3 === 0) k.add(BOX, '#7a2224', { x: g * 1.35, y: 1.15, z, sx: 0.05, sy: 2.1, sz: 0.85 });
        (this.dusk ? glow : k).add(BOX, this.dusk ? '#ffd27a' : '#54707f', { x: g * 1.37, y: 2.45, z, sx: 0.05, sy: 0.78, sz: i % 3 ? 1.05 : 0.5 });
      }
    for (const g of [-1, 1]) k.add(BOX, '#3a2a2a', { y: 1.2, z: g * (L / 2 + 0.12), sx: 1.1, sy: 2, sz: 0.3 });
    this.wheels(k, [-L / 2 + 1.4, -L / 2 + 3, L / 2 - 3, L / 2 - 1.4]);
    return this.finish(new THREE.Group(), k, glow);
  }

  /** Where the crew rides: a platform at both ends, and a lookout on the roof. */
  private caboose() {
    const [k, glow] = [new Kit(), new Kit()];
    const [L, body, wide, floor, top] = [CABOOSE_M, 5.5, 2.6, 1, 3.3];
    const pane = (t: object) => (this.dusk ? glow : k).add(BOX, this.dusk ? '#ffd27a' : '#54707f', t);
    k.add(BOX, BLACK, { y: 0.62, sx: 2.1, sy: 0.4, sz: L - 0.2 });
    k.add(BOX, '#6b4a33', { y: floor - 0.02, sx: wide, sy: 0.1, sz: L });
    // red boards, with a dark line between each two
    k.add(BOX, RED, { y: floor + 0.08, sx: wide, sy: top - floor - 0.08, sz: body });
    for (const g of [-1, 1]) {
      for (let z = -body / 2 + 0.34; z < body / 2 - 0.2; z += 0.34) k.add(BOX, shade(RED, 0.72), { x: (g * wide) / 2, y: floor + 0.1, z, sx: 0.03, sy: top - floor - 0.3, sz: 0.045 });
      k.add(BOX, GOLD, { x: (g * wide) / 2, y: floor + 0.42, sx: 0.05, sy: 0.09, sz: body });
      for (const z of [-1.55, 1.55]) {
        k.add(BOX, CREAM, { x: (g * wide) / 2, y: 2.02, z, sx: 0.07, sy: 0.96, sz: 0.86 });
        pane({ x: (g * wide) / 2, y: 2.12, z, sx: 0.11, sy: 0.76, sz: 0.66 });
      }
      // the number board, and the end wall's door
      k.add(BOX, CREAM, { x: (g * wide) / 2, y: 2.24, sx: 0.06, sy: 0.4, sz: 1.3 });
      k.add(BOX, shade(RED, 0.6), { x: (g * wide) / 2, y: 2.36, sx: 0.08, sy: 0.16, sz: 0.94 });
      k.add(BOX, '#7a2224', { x: -0.45, y: floor + 0.08, z: (g * body) / 2, sx: 0.8, sy: 1.95, sz: 0.06 });
      pane({ x: -0.45, y: 2.2, z: (g * body) / 2, sx: 0.46, sy: 0.5, sz: 0.1 });
    }
    // the roof reaches out over both platforms
    k.add(BOX, '#4a4b54', { y: top, sx: wide + 0.24, sy: 0.14, sz: L });
    k.add(BOX, '#565760', { y: top + 0.14, sx: wide - 0.5, sy: 0.12, sz: L });
    // the lookout, with windows all round
    const up = top + 0.24;
    k.add(BOX, RED, { y: up, sx: 2.1, sy: 0.92, sz: 2.1 });
    k.add(BOX, '#4a4b54', { y: up + 0.92, sx: 2.4, sy: 0.1, sz: 2.46 });
    k.add(BOX, '#565760', { y: up + 1.02, sx: 1.6, sy: 0.09, sz: 2.46 });
    for (const g of [-1, 1])
      for (const at of [-0.5, 0.5]) {
        pane({ x: g * 1.05, y: up + 0.28, z: at, sx: 0.06, sy: 0.48, sz: 0.68 });
        pane({ x: at, y: up + 0.28, z: g * 1.05, sx: 0.68, sy: 0.48, sz: 0.06 });
      }
    // the stove's pipe
    k.add(CYL8, BLACK, { x: 0.7, y: top, z: 2, sx: 0.2, sy: 1.05, sz: 0.2 });
    k.add(CONE4, BLACK, { x: 0.7, y: top + 1.05, z: 2, sx: 0.4, sy: 0.2, sz: 0.4 });
    for (const g of [-1, 1]) {
      const end = (g * (L - 0.16)) / 2;
      // posts, rails with a gap for the steps, and a ladder up the outside
      for (const x of [-1.2, 1.2]) k.add(BOX, GOLD, { x, y: floor, z: end, sx: 0.07, sy: top - floor, sz: 0.07 });
      for (const y of [1.45, 1.9]) k.add(BOX, GOLD, { y, z: end, sx: 2.4, sy: 0.06, sz: 0.06 });
      for (const x of [-0.8, -0.4, 0]) k.add(BOX, GOLD, { x, y: floor, z: end, sx: 0.05, sy: 0.92, sz: 0.05 });
      for (const x of [0.42, 0.86]) k.add(BOX, BLACK, { x, y: floor, z: end + g * 0.07, sx: 0.06, sy: top - floor + 0.5, sz: 0.06 });
      for (let y = floor + 0.25; y < top + 0.4; y += 0.32) k.add(BOX, BLACK, { x: 0.64, y, z: end + g * 0.07, sx: 0.44, sy: 0.05, sz: 0.05 });
      for (const x of [-1.2, 1.2]) for (const [y, out] of [[0.36, 0.16], [0.68, 0]]) k.add(BOX, BLACK, { x: x + Math.sign(x) * out, y, z: end - g * 0.5, sx: 0.4, sy: 0.07, sz: 0.62 });
      // the brake
      k.add(CYL8, BLACK, { x: -1, y: floor, z: end - g * 0.16, sx: 0.06, sy: 1.25, sz: 0.06 });
      k.add(new THREE.TorusGeometry(0.24, 0.035, 4, 12).rotateX(Math.PI / 2), BLACK, { x: -1, y: floor + 1.25, z: end - g * 0.16 });
      // red lamps at the back, at both corners
      if (g < 0) for (const x of [-1.32, 1.32]) (this.dusk ? glow : k).add(BOX, '#ff5a4a', { x, y: 2.3, z: end, sx: 0.24, sy: 0.3, sz: 0.24 });
    }
    // the conductor, seeing you off
    const [cx, cz, tall] = [-0.35, -L / 2 + 0.72, 1.32];
    const coat = '#27406e';
    k.push(cx, floor + 0.08, cz, Math.PI, 0, tall);
    k.add(slice(0, NECK, 4, 1, undefined, 10), coat);
    k.add(slice(NECK, 1, 4, 1, undefined, 10), '#d9a47e');
    for (const y of [0.24, 0.36, 0.48]) k.add(BOX, GOLD, { y, z: 0.25, sx: 0.045, sy: 0.045, sz: 0.03 });
    for (const x of [-0.07, 0.07]) k.add(BOX, '#26201e', { x, y: 0.7, z: 0.2, sx: 0.03, sy: 0.055, sz: 0.03 });
    k.add(CYL12, coat, { y: 0.84, sx: 0.4, sy: 0.17, sz: 0.4 });
    k.add(CYL12, GOLD, { y: 0.85, sx: 0.41, sy: 0.035, sz: 0.41 });
    k.add(BOX, '#26201e', { y: 0.845, z: 0.21, sx: 0.26, sy: 0.025, sz: 0.14 });
    k.pop();
    this.wheels(k, [-L / 2 + 1.1, -L / 2 + 2.3, L / 2 - 2.3, L / 2 - 1.1]);
    return this.finish(new THREE.Group(), k, glow);
  }

  private wheels(k: Kit, zs: number[]) {
    for (const x of [-0.8, 0.8]) for (const z of zs) k.add(DISC, '#3a3b42', { x, y: 0.46, z, sx: 0.14, sy: 0.92, sz: 0.92 });
  }

  /** Put the train where it is now; null when there's none about. */
  place(dt: number, at: TrainAt | null) {
    const [a, b] = this.rail.mouths;
    for (const { obj, mid, reach } of this.cars) {
      obj.visible = false;
      if (!at) continue;
      const s = at.s - at.dir * mid;
      if (s < a - HIDE_M || s > b + HIDE_M) continue;
      obj.visible = true;
      // it stands on the line at both ends, so it follows the bends and the slopes
      const [f, r] = [this.rail.at(s + at.dir * reach), this.rail.at(s - at.dir * reach)];
      obj.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
      obj.lookAt(f.x, f.y, f.z);
    }
    if (at) {
      this.turn += (at.v * dt) / WHEEL_R;
      for (const w of this.axles) w.rotation.x = this.turn;
      this.rods.position.set(0, WHEEL_R - Math.sin(this.turn) * CRANK_R, Math.cos(this.turn) * CRANK_R);
    }
    this.puff(dt, at);
  }

  private puff(dt: number, at: TrainAt | null) {
    const [a, b] = this.rail.mouths;
    this.sincePuff += dt;
    if (at && at.s > a + 6 && at.s < b && this.sincePuff > this.puffEvery()) {
      this.sincePuff = 0;
      const engine = this.cars[0].obj;
      engine.updateMatrixWorld();
      this.smoke.push({ at: engine.localToWorld(new THREE.Vector3(0, 4.6, 4.05)), age: 0, size: 0.8 + Math.random() * 0.5 });
    }
    this.smoke = this.smoke.filter((p) => (p.age += dt) < PUFF_LIFE_S).slice(-this.puffs.instanceMatrix.count);
    this.smoke.forEach((p, i) => {
      const u = p.age / PUFF_LIFE_S;
      p.at.y += dt * (3.4 - 2.4 * u);
      p.at.x += dt * 0.8;
      // it billows out, then thins away
      this.dummy.position.copy(p.at);
      this.dummy.scale.setScalar(p.size * (0.45 + 2.1 * Math.sqrt(u)) * Math.min(1, (1 - u) * 2.2));
      this.dummy.rotation.set(p.size * 9, p.size * 23, 0);
      this.dummy.updateMatrix();
      this.puffs.setMatrixAt(i, this.dummy.matrix);
    });
    this.puffs.count = this.smoke.length;
    this.puffs.instanceMatrix.needsUpdate = true;
  }
}
